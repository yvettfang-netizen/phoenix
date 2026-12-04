export type ClassroomPlan = {
  goals: string[];
  sections: {title:string; minutes:number; body:string}[];
};

// Public prompts and learning objectives. The original worksheet is also
// stored verbatim in each version for readers using the full-text mode.
const warmUp = {title:"Warm-up",minutes:5,body:"Say how you feel and describe one thing at school."};
const interview = {title:"Interview",minutes:17,body:
  "Tell me about something you found difficult to learn. How did you improve? Give a reason and an example. What would you do differently next time?\n"+
  "If you disagreed with a classmate during a group project, what would you do? Explain how you would listen and find a solution."};
const maths = {title:"Maths",minutes:15,body:[
  "show your working.",
  "1. Find 1/2 of 18.",
  "2. Find 1/4 of 28.",
  "3. Find 3/4 of 20.",
  "4. Find 25% of 40.",
  "5. Find 50% of 26.",
  "6. A book costs £20. It has a 10% discount. How much is the discount?",
].join("\n")};
const reasoning = {title:"Verbal reasoning",minutes:15,body:[
  "explain your rule.",
  "1. Hot : cold :: early : ___",
  "2. Book : read :: music : ___",
  "3. Which word is closest to careful: careless, cautious, noisy, hurried?",
  "4. Seed : plant :: egg : ___",
  "5. Continue C, F, I, L, ___.",
].join("\n")};
const review = {title:"Review",minutes:5,body:"retry one question with your teacher."};
const exit = {title:"Exit ticket",minutes:3,body:"What did you learn? What will you practise next?"};

const speaking = {title:"Speaking",minutes:10,body:
  "Prepare a 30–45 second answer: Tell me about something you found difficult to learn. How did you improve? Then answer: What would you do differently next time? Write brief notes here; share any recording only through your teacher's approved channel."};
const homeMaths = {title:"Maths",minutes:10,body:"show your working.\n1. Find 1/2 of 32.\n2. Find 1/4 of 36.\n3. Find 25% of 60."};
const homeReasoning = {title:"Verbal reasoning and reflection",minutes:10,body:[
  "explain your rule.",
  "1. Big : small :: tall : ___",
  "2. Which does not belong: violin, piano, guitar, carrot?",
  "3. Continue 5, 10, 15, 20, ___.",
  "",
  "Reflection: Which question was hardest? What would you like your teacher to explain?",
].join("\n")};

export const lesson09: {key:string;title:string;question:string;lessonPlan:ClassroomPlan}[] = [
  {key:"year8-entry-09-class-v1",title:"Lesson 09 | Class practice (60 min)",question:[
    `Warm-up (5 min): ${warmUp.body}`,
    `A. Interview (17 min)\n${interview.body}`,
    `B. Maths (15 min) — ${maths.body}`,
    `C. Verbal reasoning (15 min) — ${reasoning.body}`,
    `Review (5 min): ${review.body}\nExit ticket (3 min): ${exit.body}`,
  ].join("\n\n"),lessonPlan:{
    goals:["Give a reason and a specific example in an English interview.",
      "Work out fractions and percentages of quantities and show your reasoning.",
      "Explain the relationship or rule behind a verbal reasoning answer."],
    sections:[warmUp,interview,maths,reasoning,review,exit],
  }},
  {key:"year8-entry-09-homework-v1",title:"Lesson 09 | Homework (30 min)",question:[
    `A. Speaking (10 min)\n${speaking.body}`,
    `B. Maths (10 min) — ${homeMaths.body}`,
    `C. Verbal reasoning (10 min) — ${homeReasoning.body}`,
  ].join("\n\n"),lessonPlan:{
    goals:["Prepare a 30–45 second English interview answer and a follow-up.",
      "Apply fractions and percentages independently.",
      "Explain your verbal reasoning rule and identify one question to revisit."],
    sections:[speaking,homeMaths,homeReasoning],
  }},
];
