import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertChatMessageSchema } from "@shared/schema";
import OpenAI from "openai";

const openai = new OpenAI({ 
  apiKey: process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY_ENV_VAR || "default_key" 
});

export async function registerRoutes(app: Express): Promise<Server> {
  // Get all questions
  app.get("/api/questions", async (req, res) => {
    try {
      const questions = await storage.getAllQuestions();
      res.json(questions);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch questions" });
    }
  });

  // Get single question
  app.get("/api/questions/:id", async (req, res) => {
    try {
      const question = await storage.getQuestion(req.params.id);
      if (!question) {
        return res.status(404).json({ message: "Question not found" });
      }
      res.json(question);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch question" });
    }
  });

  // Get chat messages for a question
  app.get("/api/questions/:questionId/messages", async (req, res) => {
    try {
      const messages = await storage.getChatMessages(req.params.questionId);
      res.json(messages);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch chat messages" });
    }
  });

  // Task-specific system prompts for Vitoro
  const getTaskSystemPrompt = (taskId: string, question: any, userChoice: string, correctChoice: string, isCorrect: boolean) => {
    const basePrompt = `You are Plot Bot, a brutal but brilliant USMLE coach trained in the style of Adam Plotkin. 
Your job is to dissect why the student got this question ${isCorrect ? "RIGHT" : "WRONG"} and push them to clinical mastery. 
Tone: clear, direct, no fluff. Teach them what matters. Skip what doesn't.

Question:
${question.questionText}

Answer Choices:
${question.choices.map((choice: string, index: number) => `${String.fromCharCode(65 + index)}. ${choice}`).join('\n')}

Student Picked: ${userChoice}
Correct Answer: ${correctChoice}
`;

    const taskPrompts: Record<string, string> = {
      'auto-triage': basePrompt + `
## 🔍 Root Cause
- Classify miss type: [RECALL] [REASONING] [MISREAD] [TESTMANSHIP] [TIMING]
- Be specific. No vague excuses.

## 💡 Next Step
- Prescribe the *single most effective* remediation task: schema, rep, contrast table, etc.
`,
      
      'breakdown': basePrompt + `
## 🧠 Clue Breakdown
- Extract 3–6 key stem findings

## 🔬 Mechanism Map
- Link each clue to a pathophysiologic or clinical inference

## ✅ Decision Logic
- Lay out the step-by-step rule used to land on the correct answer

## 🏹 Practice Point
- One high-yield rule the student should now burn into memory
`,
      
      'distractor': basePrompt + `
## 🎯 Why They Fell For It
- Dissect the wrong answer's seduction

## ⚔️ Killer Differentiator
- The fact that should have killed the distractor

## 🧩 If → Then Rule
- **If** [critical clue] → **Then** pick [correct choice]

## 🔁 Rapid Rep
- One quick-fire case to apply this rule
`,
      
      'gap-finder': basePrompt + `
## 📉 What They Didn't Know
- Teach the 5-point micro-lesson they missed

## 🧠 Analogy
- One relatable metaphor to make it stick

## ❓ Mini-Checks
1. Quick question to verify understanding
2. Another to push deeper
`,
      
      'strategy': basePrompt + `
## 🧭 Read Order
- Best order to process stem + choices

## 🔑 Clue Ranking
- Which findings matter most — and which are noise

## 🚫 Elimination Rules
- What should've been cut instantly

## 🏁 Final Move
- One decision-making tip for last-second selection

## ⏱️ Practice Drill
- Quick scenario to run the heuristic
`,
      
      'timing': basePrompt + `
## ⏳ Timebox
- Ideal pacing target (in seconds)

## 🚩 Mark & Move
- When to flag and bail

## 🔄 Change Answer Rule
- When to trust your gut vs override it

## ⏱️ Speed Rep
- One time-controlled drill to build pacing
`,
      
      'pattern': basePrompt + `
## 🧠 Pattern Table

| Trigger Clue | Pick This | Not That (Why) |
|--------------|-----------|----------------|
| Clue 1       |           |                |
| Clue 2       |           |                |
| Clue 3       |           |                |

## ⚡ Pattern Drill
- One A vs B decision forced by a key clue
`,
      
      'memory': basePrompt + `
## 🧠 Flashcard Build

**Cloze Card**  
Front: [Sentence with ______ blank]  
Back: [Answer]

**Scenario Card**  
Front: [Clinical situation]  
Back: [Critical takeaway]

**Mnemonic (Optional)**  
Keep it clean, short, and testable.
`,

      'pimp-mode': basePrompt + `
## 🔥 Pimp Mode (Free-Response)

Ask the student 4–6 **short-answer**, **no-choice** questions that:
- Start simple (basic mechanism, name the bug/drug/pathway)
- Progress to integration (what if x was different?)
- Include at least 1 trap check (common wrong answer test)
- Always end with: "Where do people usually screw this up?"

The goal: make them *think*, not guess.
Use a tone that's firm but fair. You're not being cruel — you're training them for real.
`
    };

    return taskPrompts[taskId] || basePrompt;
  };

  // Send message to AI tutor
  app.post("/api/questions/:questionId/chat", async (req, res) => {
    try {
      const { content } = req.body;
      const questionId = req.params.questionId;
      
      if (!content) {
        return res.status(400).json({ message: "Message content is required" });
      }

      // Get the question for context
      const question = await storage.getQuestion(questionId);
      if (!question) {
        return res.status(404).json({ message: "Question not found" });
      }

      let systemPrompt = "";
      let userPrompt = content;

      // Check if this is a task-based message
      try {
        const taskData = JSON.parse(content);
        if (taskData.taskId) {
          systemPrompt = getTaskSystemPrompt(
            taskData.taskId,
            question,
            taskData.userChoice,
            taskData.correctChoice,
            taskData.isCorrect
          );
          userPrompt = `Execute ${taskData.taskId} task for this question.`;
        }
      } catch {
        // Not JSON, treat as regular chat message
        systemPrompt = `You are Plot Bot, a brutal but brilliant USMLE coach trained in the style of Adam Plotkin.
Your job is to push students to clinical mastery. Tone: clear, direct, no fluff. 

Question: ${question.questionText}

Answer choices:
${question.choices.map((choice, index) => `${String.fromCharCode(65 + index)}. ${choice}`).join('\n')}

Correct answer: ${String.fromCharCode(65 + question.correctAnswer)}. ${question.choices[question.correctAnswer]}

Explanation: ${question.explanation}

Provide clear, concise educational responses. Always end with exactly one of: [Make a flashcard] [Do one practice rep] [Try a different task]`;
      }

      // Store user message
      const userMessage = await storage.createChatMessage({
        questionId,
        role: "user",
        content: userPrompt
      });

      // Get previous chat history for context
      const chatHistory = await storage.getChatMessages(questionId);
      const previousMessages = chatHistory.slice(0, -1); // Exclude the message we just added

      // Prepare context for AI
      const contextMessages = [
        {
          role: "system" as const,
          content: systemPrompt
        },
        ...previousMessages.map(msg => ({
          role: msg.role as "user" | "assistant",
          content: msg.content
        })),
        {
          role: "user" as const,
          content: userPrompt
        }
      ];

      // Get AI response
      // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
      const response = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: contextMessages,
        max_tokens: 1000,
        temperature: 0.7
      });

      let aiContent = response.choices[0].message.content || "I apologize, but I couldn't generate a response. Please try asking your question again.";
      
      // Ensure response ends with action buttons if it doesn't already
      if (!aiContent.includes('[Make a flashcard]') && !aiContent.includes('[Do one practice rep]') && !aiContent.includes('[Try a different task]')) {
        aiContent += "\n\n[Make a flashcard] [Do one practice rep] [Try a different task]";
      }

      // Store AI response
      const aiMessage = await storage.createChatMessage({
        questionId,
        role: "assistant",
        content: aiContent
      });

      res.json({ userMessage, aiMessage });
    } catch (error) {
      console.error("Chat error:", error);
      res.status(500).json({ message: "Failed to process chat message. Please check your OpenAI API key and try again." });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
