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

      // Store user message
      const userMessage = await storage.createChatMessage({
        questionId,
        role: "user",
        content
      });

      // Get previous chat history for context
      const chatHistory = await storage.getChatMessages(questionId);
      const previousMessages = chatHistory.slice(0, -1); // Exclude the message we just added

      // Prepare context for AI
      const contextMessages = [
        {
          role: "system" as const,
          content: `You are an AI medical tutor helping students prepare for board exams. You are discussing this question:

Question: ${question.questionText}

Answer choices:
${question.choices.map((choice, index) => `${String.fromCharCode(65 + index)}. ${choice}`).join('\n')}

Correct answer: ${String.fromCharCode(65 + question.correctAnswer)}. ${question.choices[question.correctAnswer]}

Explanation: ${question.explanation}

Please provide clear, educational responses that help the student understand medical concepts. Be encouraging and thorough in your explanations.`
        },
        ...previousMessages.map(msg => ({
          role: msg.role as "user" | "assistant",
          content: msg.content
        })),
        {
          role: "user" as const,
          content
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

      const aiContent = response.choices[0].message.content || "I apologize, but I couldn't generate a response. Please try asking your question again.";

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
