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
      'auto-triage': basePrompt + "\nDiagnose why this question was missed. Categories: RECALL, REASONING, MISREAD, TESTMANSHIP, TIMING. Format your response with markdown:\n\n## Root Cause Analysis\nIdentify the primary reason for missing this question.\n\n## Suggested Next Step\nRecommend the most appropriate tutor task to address this issue.",
      
      'breakdown': basePrompt + "\nExtract key clues and map to pathophysiology. Format with markdown:\n\n## Key Signals\nList 3-6 critical clues from the stem.\n\n## Pathophysiology Mapping\nConnect clues to underlying mechanism.\n\n## Selection Rule\nState the decision rule.\n\n## Answer Choice\nExplain the correct choice.\n\n## Practice Point\nOne key takeaway.",
      
      'distractor': basePrompt + "\nAnalyze wrong answer appeal. Format with markdown:\n\n## Temptation Cues\nWhy the wrong answer looked appealing.\n\n## Killer Differentiator\nThe critical distinction favoring the correct answer.\n\n## If-Then Rule\n**If:** [condition] → **Then:** [action]\n\n## Practice Question\nQuick application scenario.",
      
      'gap-finder': basePrompt + "\nTeach the missing concept. Format with markdown:\n\n## Micro-Lesson\n- Point 1\n- Point 2\n- Point 3\n- Point 4\n- Point 5\n\n## Analogy\nRelatable comparison to solidify understanding.\n\n## Mini-Checks\n1. First check question\n2. Second check question",
      
      'strategy': basePrompt + "\nProvide test-taking strategy. Format with markdown:\n\n## Read Order\nOptimal sequence for processing the question.\n\n## Clue Priority\nRank importance of different clues.\n\n## Elimination Rules\nSystematic approach to rule out options.\n\n## Last-Mile Heuristic\nFinal decision-making approach.\n\n## Practice Application\nQuick scenario to apply strategy.",
      
      'timing': basePrompt + "\nOptimize pacing strategy. Format with markdown:\n\n## Target Timebox\nRecommended time allocation.\n\n## Mark & Move Rule\nWhen to flag and continue.\n\n## Change Answer Rule\nWhen to trust vs. change your initial choice.\n\n## Pacing Drill\nExercise to improve timing.",
      
      'pattern': basePrompt + "\nCreate distinction table. Format with markdown:\n\n## Contrast Table\n\n| Trigger Clue | Pick This | Not That (Why) |\n|-------------|-----------|----------------|\n| Clue 1 | Option A | Option B (reason) |\n| Clue 2 | Option C | Option D (reason) |\n| Clue 3 | Option E | Option F (reason) |\n\n## Micro-Quiz\nQuick forced-choice question to reinforce pattern.",
      
      'memory': basePrompt + "\nCreate memory aids. Format with markdown:\n\n## Cloze Card\n**Front:** [Statement with _____ blank]  \n**Back:** [Answer]\n\n## Application Card\n**Front:** [Clinical scenario]  \n**Back:** [Key concept application]\n\n## Mnemonic\n**5-7 word memory device:** [Your mnemonic here]"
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
