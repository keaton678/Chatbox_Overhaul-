import { type User, type InsertUser, type Question, type InsertQuestion, type ChatMessage, type InsertChatMessage } from "@shared/schema";
import { randomUUID } from "crypto";

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  
  getQuestion(id: string): Promise<Question | undefined>;
  getAllQuestions(): Promise<Question[]>;
  getQuestionsByCategory(category: string): Promise<Question[]>;
  createQuestion(question: InsertQuestion): Promise<Question>;
  
  getChatMessages(questionId: string): Promise<ChatMessage[]>;
  createChatMessage(message: InsertChatMessage): Promise<ChatMessage>;
}

export class MemStorage implements IStorage {
  private users: Map<string, User>;
  private questions: Map<string, Question>;
  private chatMessages: Map<string, ChatMessage>;

  constructor() {
    this.users = new Map();
    this.questions = new Map();
    this.chatMessages = new Map();
    this.seedQuestions();
  }

  private seedQuestions() {
    const sampleQuestions: InsertQuestion[] = [
      {
        category: "Internal Medicine",
        questionText: "A 45-year-old male presents to the emergency department with severe chest pain that began 2 hours ago. The pain is described as crushing, substernal, and radiating to the left arm. He has a history of hypertension and diabetes mellitus. His vital signs show blood pressure 160/90 mmHg, heart rate 110 bpm, and oxygen saturation 95% on room air. What is the most appropriate next step in management?",
        choices: [
          "Order an immediate 12-lead ECG and obtain cardiac troponins",
          "Administer sublingual nitroglycerin and reassess",
          "Start oxygen therapy and obtain chest X-ray",
          "Schedule an urgent stress test and echocardiogram"
        ],
        correctAnswer: 0,
        explanation: "In a patient presenting with chest pain and risk factors for coronary artery disease, the immediate priority is to rule out acute myocardial infarction. A 12-lead ECG can quickly identify ST-elevation myocardial infarction (STEMI), and cardiac troponins will help confirm myocardial injury. Time is critical in acute MI management.",
        difficulty: "Intermediate"
      },
      {
        category: "Internal Medicine",
        questionText: "A 32-year-old female presents with fatigue, weight gain, and cold intolerance over the past 6 months. Physical examination reveals bradycardia, dry skin, and delayed deep tendon reflexes. Laboratory studies show TSH 45 mU/L (normal 0.4-4.0) and free T4 0.3 ng/dL (normal 0.8-1.8). What is the most appropriate initial treatment?",
        choices: [
          "Levothyroxine 25 mcg daily",
          "Levothyroxine 100 mcg daily",
          "Liothyronine 25 mcg daily",
          "Propylthiouracil 100 mg three times daily"
        ],
        correctAnswer: 0,
        explanation: "This patient has primary hypothyroidism based on elevated TSH and low free T4. Treatment should begin with a low dose of levothyroxine (25-50 mcg daily) in most patients, especially those who are young and healthy, to avoid precipitating cardiac arrhythmias or angina.",
        difficulty: "Basic"
      }
    ];

    sampleQuestions.forEach(question => {
      this.createQuestion(question);
    });
  }

  async getUser(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = randomUUID();
    const user: User = { ...insertUser, id };
    this.users.set(id, user);
    return user;
  }

  async getQuestion(id: string): Promise<Question | undefined> {
    return this.questions.get(id);
  }

  async getAllQuestions(): Promise<Question[]> {
    return Array.from(this.questions.values());
  }

  async getQuestionsByCategory(category: string): Promise<Question[]> {
    return Array.from(this.questions.values()).filter(q => q.category === category);
  }

  async createQuestion(insertQuestion: InsertQuestion): Promise<Question> {
    const id = randomUUID();
    const question: Question = { ...insertQuestion, id };
    this.questions.set(id, question);
    return question;
  }

  async getChatMessages(questionId: string): Promise<ChatMessage[]> {
    return Array.from(this.chatMessages.values())
      .filter(msg => msg.questionId === questionId)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  async createChatMessage(insertMessage: InsertChatMessage): Promise<ChatMessage> {
    const id = randomUUID();
    const message: ChatMessage = { 
      id,
      questionId: insertMessage.questionId,
      role: insertMessage.role,
      content: insertMessage.content,
      timestamp: new Date().toISOString()
    };
    this.chatMessages.set(id, message);
    return message;
  }
}

export const storage = new MemStorage();
