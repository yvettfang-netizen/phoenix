export const projectIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function studentHubPanel(projectId) {
  if (!projectIdPattern.test(projectId)) throw new Error("Invalid Service Project");
  return `<section id="student-hub" data-project-id="${projectId}">
  <h1>学生申请资料</h1><p>审核家庭明确共享给本服务项目的档案版本与材料。</p>
  <div class="actions"><label>已共享版本<select id="student-hub-shares"></select></label>
  <button id="student-hub-refresh" type="button">重新核对授权</button></div>
  <p id="student-hub-status" role="status"></p><div id="student-hub-detail"></div>
  </section>`;
}

// Serialized into the existing private workbench, with the same CSP nonce.
export function runStudentHubPanel() {
  const panel = document.getElementById("student-hub");
  const choices = document.getElementById("student-hub-shares");
  const notice = document.getElementById("student-hub-status");
  const detail = document.getElementById("student-hub-detail");
  const id = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const studentRef = /^stu_[a-f0-9]{32}$/;
  const project = panel.dataset.projectId;
  const endpoint = "/internal/website-consultations/service-projects/" + project + "/student-application";
  const labels = { RESUME: "简历", TRANSCRIPT: "成绩单", LANGUAGE: "语言成绩", ENROLLMENT: "在读证明",
    GRADUATION: "毕业证", DEGREE: "学位证", SUPPLEMENTAL: "补充材料", RECOMMENDATION: "推荐信",
    PERSONAL_STATEMENT: "个人陈述", CERTIFICATE: "证书", PORTFOLIO: "作品集" };
  const fields = { school: "学校", level: "阶段", program: "项目", qualification: "学历／资格",
    start: "开始", end: "结束", subject: "科目", score: "成绩", scale: "评分标准", date: "日期",
    exam: "语言考试", title: "名称", organization: "机构", description: "说明", issuer: "颁发机构", body: "内容" };
  const sections = { education: "教育经历", scores: "成绩", languages: "语言成绩", experiences: "经历",
    certificates: "证书", essays: "文书" };
  const materialStatus = { SUBMITTED: "待核验", APPROVED: "已核验", CHANGES_REQUESTED: "已要求补件" };
  const profileStatus = { VERIFIED: "已核验", CHANGES_REQUESTED: "需补充" };
  const profileNoteMaxBytes = 512;
  let active = new AbortController();
  let reads = [];
  let generation = 0;

  function el(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(label, action) {
    const control = el("button", label);
    control.type = "button";
    control.addEventListener("click", action);
    return control;
  }

  function reset(clearShares) {
    active.abort();
    active = new AbortController();
    generation++;
    detail.replaceChildren();
    if (clearShares) {
      reads = [];
      choices.replaceChildren(new Option("请选择共享版本", ""));
    }
    return generation;
  }

  async function request(path, body) {
    const response = await fetch(endpoint + path, {
      method: body === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store",
      signal: active.signal, ...(body === undefined ? {} : {
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      })
    });
    if (!response.ok) throw Object.assign(new Error("Student application request failed"), { status: response.status });
    return response.json();
  }

  function showError(error, epoch, clearForAuthorization = true) {
    if (generation !== epoch || error.name === "AbortError") return;
    if (clearForAuthorization && [401, 403].includes(error.status)) reset(true);
    notice.textContent = error.status === 401 ? "员工会话已失效，请重新登录。" :
      error.status === 403 ? "当前账号或项目授权不足，请重新核对权限。" :
      error.status === 409 ? "资料或方案版本已更新，请重新读取后再提交。" :
      error.status === 422 ? "请补全方案摘要、建议和有效的 HTTPS 来源。" : "操作未完成，请稍后重试。";
  }

  function reviewEditor(share, snapshotPath, review, epoch) {
    const host = el("section");
    const approved = review?.status === "APPROVED";
    host.append(el("h2", approved ? "顾问核验并批准的完整方案" : review ? "顾问已核验，待独立批准" : "顾问方案草稿"));
    const form = el("form");
    const summaryLabel = el("label", "方案摘要");
    const summary = el("textarea");
    summary.maxLength = 5000;
    summary.required = true;
    summary.value = review?.content?.summary || "";
    summaryLabel.append(summary);
    form.append(summaryLabel);
    const entries = el("div");
    form.append(entries);
    const rows = [];
    function addEntry(item = {}) {
      if (rows.length >= 20) return;
      const row = el("fieldset");
      row.append(el("legend", "项目或路径建议"));
      const controls = {};
      for (const [name, title, maxLength, type] of [["title", "项目名称", 240, "text"],
        ["sourceUrl", "来源链接（HTTPS）", 2048, "url"], ["assessment", "顾问核验与说明", 1600, "textarea"]]) {
        const label = el("label", title);
        const field = el(type === "textarea" ? "textarea" : "input");
        if (type !== "textarea") field.type = type;
        field.required = true;
        field.maxLength = maxLength;
        field.value = typeof item[name] === "string" ? item[name] : "";
        controls[name] = field;
        label.append(field);
        row.append(label);
      }
      const remove = button("移除此项", () => {
        const index = rows.indexOf(controls);
        if (index >= 0 && rows.length > 1) { rows.splice(index, 1); row.remove(); }
      });
      row.append(remove);
      rows.push(controls);
      entries.append(row);
    }
    (review?.content?.items?.length ? review.content.items : [{}]).slice(0, 20).forEach(addEntry);
    const actions = el("div");
    actions.className = "actions";
    actions.append(button("添加有来源的建议", () => addEntry()));
    const save = el("button", "提交顾问核验版本");
    save.type = "submit";
    actions.append(save);
    if (review && !approved) actions.append(button("独立批准此版本", async (event) => {
      const approval = event.currentTarget;
      approval.disabled = true;
      try {
        await request(snapshotPath + "/review/approve", { reviewId: review.id, expectedRevision: review.revision });
        if (epoch === generation) await openShare(share);
      } catch (error) { showError(error, epoch); }
      finally { approval.disabled = false; }
    }));
    if (approved && id.test(review.id)) {
      for (const [extension, title] of [["pdf", "导出 PDF"], ["xlsx", "导出 XLSX"]]) {
        const link = el("a", title);
        link.href = endpoint + snapshotPath + "/review/exports/" + review.id + "." + extension;
        link.download = "application-review-" + review.id + "." + extension;
        actions.append(link);
      }
    }
    form.append(actions);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (save.disabled || generation !== epoch) return;
      const items = rows.map(row => ({ title: row.title.value.trim(), assessment: row.assessment.value.trim(),
        sourceUrl: row.sourceUrl.value.trim() }));
      if (!summary.value.trim() || items.some(item => !item.title || !item.assessment || !/^https:\/\//i.test(item.sourceUrl))) {
        notice.textContent = "请补全方案摘要、建议和有效的 HTTPS 来源。";
        return;
      }
      save.disabled = true;
      try {
        await request(snapshotPath + "/review", { expectedRevision: review?.revision || 0,
          content: { summary: summary.value.trim(), items } });
        if (epoch === generation) await openShare(share);
      } catch (error) { showError(error, epoch); }
      finally { save.disabled = false; }
    });
    host.append(form);
    return host;
  }

  function materialReviewPanel(file, path, epoch) {
    const panel = el("div");
    const result = el("div");
    const route = path + "/materials/" + file.versionId + "/review";
    function render(decision) {
      if (epoch !== generation) return;
      if (!decision || decision.versionId !== file.versionId || !Object.hasOwn(materialStatus, decision.status)) {
        throw new Error("Material decision scope changed");
      }
      result.replaceChildren(el("p", materialStatus[decision.status]));
      if (decision.note) result.append(el("p", decision.note));
      if (!decision.canReview || decision.status !== "SUBMITTED") return;
      const form = el("form");
      const select = el("select");
      select.append(new Option("核验通过", "APPROVED"), new Option("要求补件", "CHANGES_REQUESTED"));
      const decisionLabel = el("label", "材料审核结论");
      decisionLabel.append(select);
      const noteLabel = el("label", "审核说明，要求补件时必填");
      const note = el("textarea");
      note.maxLength = 2000;
      noteLabel.append(note);
      const save = el("button", "提交材料审核");
      save.type = "submit";
      form.append(decisionLabel, noteLabel, save);
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (save.disabled || epoch !== generation) return;
        const text = note.value.trim();
        if (select.value === "CHANGES_REQUESTED" && !text) {
          notice.textContent = "请填写要补充或更换的内容。";
          return;
        }
        save.disabled = true;
        try {
          render(await request(route, { decision: select.value, note: text }));
          if (epoch === generation) notice.textContent = "材料审核已记录。";
        } catch (error) { showError(error, epoch); }
        finally { save.disabled = false; }
      });
      result.append(form);
    }
    const open = button("读取材料审核", async () => {
      open.disabled = true;
      result.replaceChildren(el("p", "正在核对材料版本…"));
      try { render(await request(route)); }
      catch (error) { showError(error, epoch); }
      finally { open.disabled = false; }
    });
    panel.append(open, result);
    return panel;
  }

  function utf8Bytes(value) {
    return new TextEncoder().encode(value).byteLength;
  }

  function pinnedMaterials(snapshot) {
    const materials = Array.isArray(snapshot.materials) ? snapshot.materials.filter(file => file && id.test(file.versionId)) : [];
    const totals = new Map(), positions = new Map();
    for (const file of materials) totals.set(file.category, (totals.get(file.category) || 0) + 1);
    return materials.map(file => {
      const position = (positions.get(file.category) || 0) + 1;
      positions.set(file.category, position);
      const displayLabel = (labels[file.category] || "项目材料") + (totals.get(file.category) > 1 ? " " + position : "");
      return { ...file, displayLabel };
    });
  }

  function profileRows(snapshot) {
    const result = [];
    for (const [section, sectionTitle] of Object.entries(sections)) {
      const rows = snapshot.sections?.[section];
      if (!Array.isArray(rows)) continue;
      rows.forEach((row, rowIndex) => {
        if (!row || typeof row !== "object") return;
        for (const [field, fieldTitle] of Object.entries(fields)) {
          if (typeof row[field] !== "string") continue;
          result.push({ section, sectionTitle, rowIndex, field, fieldTitle, value: String(row[field]) });
        }
      });
    }
    return result;
  }

  function profileKey(section, rowIndex, field) {
    return section + ":" + rowIndex + ":" + field;
  }

  function validateProfileReview(snapshot, response) {
    if (!response || response.profileRevision !== snapshot.profileRevision || typeof response.canReview !== "boolean" ||
        !Array.isArray(response.decisions) || response.decisions.length > 750) throw new Error("Profile review scope changed");
    const rows = profileRows(snapshot);
    const rowKeys = new Set(rows.map(row => profileKey(row.section, row.rowIndex, row.field)));
    const pinnedIds = new Set((snapshot.materials || []).filter(file => file && id.test(file.versionId)).map(file => file.versionId));
    const seen = new Set();
    for (const decision of response.decisions) {
      if (!decision || !rowKeys.has(profileKey(decision.section, decision.rowIndex, decision.field)) ||
          !Object.hasOwn(profileStatus, decision.status) || typeof decision.note !== "string" ||
          (decision.evidenceVersionId !== null && !id.test(decision.evidenceVersionId)) ||
          (decision.status === "VERIFIED" && (!decision.evidenceVersionId || !pinnedIds.has(decision.evidenceVersionId))) ||
          (decision.status === "CHANGES_REQUESTED" && decision.evidenceVersionId !== null) ||
          typeof decision.reviewedAt !== "string" || !Number.isFinite(Date.parse(decision.reviewedAt))) {
        throw new Error("Profile review decision scope changed");
      }
      const key = profileKey(decision.section, decision.rowIndex, decision.field);
      if (seen.has(key)) throw new Error("Profile review decision duplicated");
      seen.add(key);
    }
    return response;
  }

  function profileReviewPanel(snapshot, path, review, share, epoch) {
    validateProfileReview(snapshot, review);
    const region = el("section");
    region.dataset.profileReview = "true";
    region.append(el("h2", "档案字段核验 · 共享档案版本 " + snapshot.profileRevision));
    region.append(el("p", review.canReview ? "请按当前共享档案逐项核验；每条决定提交后不可修改。" : "当前账号仅可查看字段核验结果。"));
    const rows = profileRows(snapshot);
    const decisions = new Map(review.decisions.map(decision => [profileKey(decision.section, decision.rowIndex, decision.field), decision]));
    const candidates = pinnedMaterials(snapshot);
    const candidateIds = new Set(candidates.map(file => file.versionId));
    if (!rows.length) {
      region.append(el("p", "当前共享档案没有可核验字段。"));
      return region;
    }
    for (const row of rows) {
      const key = profileKey(row.section, row.rowIndex, row.field);
      const block = el("fieldset");
      block.dataset.profileFieldReview = row.section + "-" + row.rowIndex + "-" + row.field;
      block.append(el("legend", row.sectionTitle + " · 第" + (row.rowIndex + 1) + "项 · " + row.fieldTitle));
      block.append(el("p", "当前值：" + row.value));
      region.append(block);
      const decision = decisions.get(key);
      if (decision) {
        block.append(el("p", "审核状态：" + profileStatus[decision.status]));
        block.append(el("p", "审核说明：" + (decision.note || "无")));
        const proof = candidates.find(file => file.versionId === decision.evidenceVersionId);
        if (proof) {
          const link = el("a", "查看固定材料证据 · " + proof.displayLabel);
          link.href = endpoint + path + "/materials/" + proof.versionId + "/download";
          link.download = "";
          block.append(link);
        }
        block.append(el("p", "审核时间：" + new Date(decision.reviewedAt).toLocaleString('zh-HK')));
        continue;
      }
      if (!review.canReview) {
        block.append(el("p", "审核状态：待顾问核验"));
        continue;
      }
      const form = el("form");
      const decisionLabel = el("label", "字段核验结论");
      const status = el("select");
      status.append(new Option("核验通过", "VERIFIED"), new Option("要求补充", "CHANGES_REQUESTED"));
      decisionLabel.append(status);
      const evidenceLabel = el("label", "固定材料依据（仅当前共享版本）");
      const evidence = el("select");
      evidence.append(new Option(candidates.length ? "选择固定材料依据" : "当前版本没有固定材料依据", ""));
      for (const file of candidates) evidence.append(new Option(file.displayLabel, file.versionId));
      evidenceLabel.append(evidence);
      const noteLabel = el("label", "核验说明（要求补充时必填，单行不超过512字节）");
      const note = el("textarea");
      note.maxLength = profileNoteMaxBytes;
      note.rows = 2;
      noteLabel.append(note);
      const save = el("button", "提交字段核验");
      save.type = "submit";
      form.append(decisionLabel, evidenceLabel, noteLabel, save);
      function syncControls() {
        const verified = status.value === "VERIFIED";
        evidence.disabled = !verified || !candidates.length;
        evidence.required = verified;
        note.required = !verified;
      }
      status.addEventListener("change", syncControls);
      syncControls();
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (save.disabled || epoch !== generation) return;
        const statusValue = status.value;
        const text = note.value.trim();
        if (/\r|\n/.test(note.value) || utf8Bytes(text) > profileNoteMaxBytes ||
            (statusValue === "CHANGES_REQUESTED" && !text)) {
          notice.textContent = "核验说明必须为单行；要求补充时必填且不超过512字节。";
          return;
        }
        if (statusValue === "VERIFIED" && (!id.test(evidence.value) || !candidateIds.has(evidence.value))) {
          notice.textContent = "请选择当前共享版本中的固定材料依据。";
          return;
        }
        save.disabled = true;
        try {
          const saved = await request(path + "/profile-review", { decisions: [{ section: row.section, rowIndex: row.rowIndex,
            field: row.field, status: statusValue, note: text, evidenceVersionId: statusValue === "VERIFIED" ? evidence.value : null }] });
          validateProfileReview(snapshot, saved);
          if (epoch === generation) {
            notice.textContent = "字段核验已记录。";
            await openShare(share);
          }
        } catch (error) {
          if (epoch === generation && error.status === 422) notice.textContent = "请核对档案字段、说明及已核验的固定材料依据。";
          else showError(error, epoch);
        }
        finally { save.disabled = false; }
      });
      block.append(form);
    }
    return region;
  }

  function pinnedDetails(snapshot, path, epoch) {
    const region = el("section");
    region.append(el("h2", "共享档案版本 " + snapshot.profileRevision));
    for (const [section, title] of Object.entries(sections)) {
      const rows = snapshot.sections?.[section];
      if (!Array.isArray(rows) || !rows.length) continue;
      const block = el("details");
      block.append(el("summary", title));
      for (const row of rows) {
        if (!row || typeof row !== "object") continue;
        const values = el("dl");
        for (const [field, label] of Object.entries(fields)) {
          if (typeof row[field] !== "string" && typeof row[field] !== "number") continue;
          values.append(el("dt", label), el("dd", String(row[field])));
        }
        block.append(values);
      }
      region.append(block);
    }
    const files = el("ul");
    for (const file of pinnedMaterials(snapshot)) {
      const item = el("li");
      const link = el("a", "下载固定版本 · " + file.displayLabel);
      link.href = endpoint + path + "/materials/" + file.versionId + "/download";
      link.download = "";
      item.append(link, materialReviewPanel(file, path, epoch));
      files.append(item);
    }
    region.append(files);
    return region;
  }

  async function openShare(share) {
    const epoch = reset(false);
    if (!share) return;
    const path = "/students/" + share.studentId + "/projects/" + project + "/snapshots/" + share.id;
    notice.textContent = "正在核对档案和方案版本…";
    try {
      const [snapshot, review, profileReview] = await Promise.all([request(path),
        request(path + "/review").catch(error => { if (error.status === 404) return null; throw error; }),
        request(path + "/profile-review").catch(error => {
          if (error.status === 404 || error.status === 503) return null;
          throw error;
        })]);
      if (generation !== epoch) return;
      if (!snapshot || snapshot.id !== share.id || snapshot.studentId !== share.studentId || snapshot.projectId !== project ||
          (review && (review.snapshotId !== share.id || review.projectId !== project ||
            review.profileRevision !== snapshot.profileRevision || !id.test(review.id)))) throw new Error("Scope changed");
      const fieldPanel = profileReview ? profileReviewPanel(snapshot, path, profileReview, share, epoch)
        : el("p", "暂时无法读取档案字段核验。");
      detail.append(pinnedDetails(snapshot, path, epoch), fieldPanel, reviewEditor(share, path, review, epoch));
      notice.textContent = "";
    } catch (error) { showError(error, epoch); }
  }

  async function load() {
    const epoch = reset(true);
    notice.textContent = "正在读取有效共享…";
    try {
      const response = await request("/snapshots");
      if (generation !== epoch) return;
      if (!Array.isArray(response?.items)) throw new Error("Invalid share list");
      reads = response.items.filter(item => item?.projectId === project && id.test(item.id) &&
        studentRef.test(item.studentId) && typeof item.studentName === "string" && Number.isInteger(item.profileRevision));
      for (const item of reads) choices.append(new Option(item.studentName + " · 档案 v" + item.profileRevision +
        (item.sharedAt ? " · " + new Date(item.sharedAt).toLocaleString("zh-CN") : ""), item.id));
      notice.textContent = reads.length ? "请选择要核验的共享版本。" : "此项目暂无可查看的家庭共享。";
    } catch (error) { showError(error, epoch); }
  }

  choices.addEventListener("change", () => void openShare(reads.find(item => item.id === choices.value)));
  document.getElementById("student-hub-refresh").addEventListener("click", () => void load());
  document.addEventListener("visibilitychange", () => { if (document.hidden) reset(true); else void load(); });
  window.addEventListener("pagehide", () => reset(true));
  void load();
}
