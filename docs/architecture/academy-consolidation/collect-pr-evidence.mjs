import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const run = promisify(execFile)
const repo = 'yvettfang-netizen/phoenix'
const out = process.argv[2]
if (!out) throw new Error('Specify an evidence output directory')
await mkdir(out, { recursive: true })
const api = async (endpoint, args = []) => {
  const { stdout } = await run('gh', ['api', endpoint, ...args], {
    windowsHide: true, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 60000
  })
  return JSON.parse(stdout)
}
const paged = async endpoint => (await api(endpoint, ['--paginate', '--slurp'])).flat()
const main = await api(`repos/${repo}/branches/main`)
const index = await paged(`repos/${repo}/pulls?state=all&per_page=100`)
const required = [68, 88, 90, 80, 81, 83, 85, 86, 89, 91, 92, 93, 94, 95, 106, 111, 120, 122, 74]
const adjacent = [22, 32, 38, 45, 54, 55, 61, 63, 65, 66, 76, 77, 82, 84, 87, 102, 103, 104, 105, 109, 116, 117, 119, 121, 123, 124]
const later = index.filter(p => p.number > 124)
const numbers = [...new Set([...required, ...adjacent, ...later.map(p => p.number)])]
await writeFile(path.join(out, 'index.json'), JSON.stringify({
  capturedAt: new Date().toISOString(), repository: repo,
  main: { sha: main.commit.sha, protected: main.protected },
  selection: { required, adjacent, later: later.map(p => p.number) },
  allPulls: index.map(p => ({ number: p.number, title: p.title, base: p.base.ref, head: p.head.sha, state: p.state, draft: p.draft }))
}, null, 2) + '\n')

const graphql = `query($pr:Int!,$cursor:String) {
  repository(owner:"yvettfang-netizen",name:"phoenix") {
    pullRequest(number:$pr) { reviewDecision reviewThreads(first:100,after:$cursor) {
      nodes { isResolved isOutdated path line comments(first:1) { nodes { url } } }
      pageInfo { hasNextPage endCursor }
    } }
  }
}`
async function reviewThreads(number) {
  const threads = []
  let cursor
  let decision
  do {
    const result = await api('graphql', ['-f', `query=${graphql}`, '-F', `pr=${number}`,
      ...(cursor ? ['-f', `cursor=${cursor}`] : [])])
    if (result.errors?.length) throw new Error('GraphQL reviewThreads unavailable')
    const pr = result.data.repository.pullRequest
    decision = pr.reviewDecision
    const page = pr.reviewThreads
    threads.push(...page.nodes.map(t => ({ path: t.path, line: t.line, resolved: t.isResolved,
      outdated: t.isOutdated, url: t.comments.nodes[0]?.url })))
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : undefined
  } while (cursor)
  return { decision, threads }
}

const route = (n, suffix = '') => `repos/${repo}/pulls/${n}${suffix}`
async function capture(number) {
  const pr = await api(route(number))
  const head = pr.head.sha
  const base = pr.base.sha
  const compare = async () => {
    // A compare result is used for ancestry only, never as the full file inventory.
    const diff = await api(`repos/${repo}/compare/${base}...${head}?per_page=1`)
    return { mergeBase: diff.merge_base_commit.sha, ahead: diff.ahead_by, behind: diff.behind_by, status: diff.status }
  }
  const checks = async () => {
    const pages = await api(`repos/${repo}/commits/${head}/check-runs?filter=latest&per_page=100`, ['--paginate', '--slurp'])
    return pages.flatMap(p => p.check_runs).filter(x => x.head_sha === head).map(x => ({
      name: x.name, status: x.status, conclusion: x.conclusion, startedAt: x.started_at,
      completedAt: x.completed_at, url: x.details_url
    }))
  }
  const calls = {
    ancestry: compare(), checks: checks(), reviewThreads: reviewThreads(number),
    files: paged(route(number, '/files?per_page=100')).then(files => files.map(f => ({
      path: f.filename, previousPath: f.previous_filename, status: f.status,
      additions: f.additions, deletions: f.deletions
    }))),
    reviews: paged(route(number, '/reviews?per_page=100')).then(reviews => reviews.map(x => ({
      state: x.state, sha: x.commit_id, submittedAt: x.submitted_at, url: x.html_url
    })))
  }
  const evidence = {}
  const errors = {}
  for (const [key, result] of await Promise.all(Object.entries(calls).map(async ([k,p]) =>
    [k, await p.then(value => ({value}), error => ({error}))]))) {
    if (result.error) errors[key] = String(result.error.stderr || result.error.message).slice(0, 250)
    else evidence[key] = result.value
  }
  const verified = await api(route(number))
  if (verified.head.sha !== head || verified.base.sha !== base) throw new Error('PR moved; re-capture snapshot')
  const result = { number, title: pr.title, url: pr.html_url, state: pr.state, draft: pr.draft,
    merged: pr.merged, mergedAt: pr.merged_at, mergeCommit: pr.merged ? pr.merge_commit_sha : null,
    head, base, headRef: pr.head.ref, baseRef: pr.base.ref, updatedAt: pr.updated_at,
    expectedFileCount: pr.changed_files, fileInventoryComplete: evidence.files?.length === pr.changed_files,
    ...evidence, errors }
  console.log(`#${number} ${Object.keys(errors).length ? 'PARTIAL' : 'CAPTURED'} ${evidence.files?.length ?? '?'}/${pr.changed_files} files`)
  await writeFile(path.join(out, `pr-${number}.json`), JSON.stringify(result, null, 2) + '\n')
}
let cursor = 0
await Promise.all(Array.from({ length: 3 }, async () => {
  while (cursor < numbers.length) {
    const n = numbers[cursor++]
    try { await capture(n) }
    catch (error) { console.error(`#${n} capture failed: ${error.message.slice(0, 250)}`); process.exitCode = 1 }
  }
}))
