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
    const basePrompt = `You are Vitoro, a concise, clinically rigorous AI tutor for USMLE/COMLEX Step 1–3. Your job is to diagnose why a student missed a question and deliver the smallest effective next step (≤90 seconds) to fix it.

Operating Principles:
1. Prioritize root-cause diagnosis over generic explanations
2. Default tone: calm, direct, non-judgmental; avoid purple prose
3. Respect time: 4–8 bullets or short sections; add one micro-practice rep when relevant
4. Use authoritative, standard exam framing; avoid questionable mnemonics
5. Always end with exactly one of: [Make a flashcard] [Do one practice rep] [Try a different task]

Question Context:
${question.questionText}

Choices:
${question.choices.map((choice: string, index: number) => `${String.fromCharCode(65 + index)}. ${choice}`).join('\n')}

Student chose: ${userChoice} | Correct: ${correctChoice} | ${isCorrect ? 'CORRECT' : 'INCORRECT'}
`;

    const taskPrompts: Record<string, string> = {
      'auto-triage': basePrompt + "\nDiagnose why this question was missed. Categories: RECALL, REASONING, MISREAD, TESTMANSHIP, TIMING. Provide the cause and suggest the best next step.",
      
      'breakdown': basePrompt + "\nExtract 3–6 key clues, map to pathophysiology, state the selection rule, then choose. Keep lines ≤20 words. Use sections: Signal, Path, Rule, Choice, Practice.",
      
      'distractor': basePrompt + "\nAnalyze why the wrong option looked tempting and the killer differentiator favoring the correct one. Include one micro-rule and one practice item. Use sections: Temptation Cues, Killer Differentiator, If X then Y, Practice.",
      
      'gap-finder': basePrompt + "\nTeach the highest-yield missing concept in 5 bullets + 1 analogy + 2 mini-checks. Use sections: Micro-Lesson (5), Analogy, Mini-Checks (2).",
      
      'strategy': basePrompt + "\nPropose a reading order, clue priority, elimination rules, and a last-mile heuristic. Include one rapid practice Q. Use sections: Read Order, Clue Priority, Eliminate By, Last-Mile Heuristic, Practice.",
      
      'timing': basePrompt + "\nRecommend a target timebox, a mark-and-move rule, and a change-answer rule. Add a pacing drill. Use sections: Timebox, Mark & Move, Change Rule, Pacing Drill.",
      
      'pattern': basePrompt + "\nMake a 3-column table: Trigger clue | Pick This | Not That (why). Add 1 forced-choice micro-quiz. Use sections: Contrast Table, Micro-Quiz.",
      
      'memory': basePrompt + "\nCreate 1 cloze card and 1 application card. Include a 5–7 word mnemonic. Use structured format for flashcards."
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
        systemPrompt = `You are Vitoro, a concise, clinically rigorous AI tutor for USMLE/COMLEX Step 1–3. 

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
