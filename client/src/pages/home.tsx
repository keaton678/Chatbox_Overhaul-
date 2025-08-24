import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Stethoscope, Clock, ChevronLeft, ChevronRight, Send, Bot, User, HelpCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { apiRequest } from "@/lib/queryClient";
import type { Question, ChatMessage } from "@shared/schema";

interface ChatResponse {
  userMessage: ChatMessage;
  aiMessage: ChatMessage;
}

export default function Home() {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [hasSubmittedAnswer, setHasSubmittedAnswer] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [showTutorTasks, setShowTutorTasks] = useState(true);
  const [showHelpDialog, setShowHelpDialog] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [streamedContent, setStreamedContent] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const queryClient = useQueryClient();

  // Fetch questions
  const { data: questions = [], isLoading: questionsLoading } = useQuery<Question[]>({
    queryKey: ["/api/questions"],
  });

  const currentQuestion = questions[currentQuestionIndex];

  // Fetch chat messages for current question
  const { data: chatMessages = [] } = useQuery<ChatMessage[]>({
    queryKey: ["/api/questions", currentQuestion?.id, "messages"],
    enabled: !!currentQuestion && hasSubmittedAnswer,
  });

  // Send chat message mutation with streaming effect
  const sendMessageMutation = useMutation<ChatResponse, Error, string>({
    mutationFn: async (content: string) => {
      const response = await apiRequest(
        "POST",
        `/api/questions/${currentQuestion.id}/chat`,
        { content }
      );
      return response.json();
    },
    onSuccess: (data) => {
      // Start streaming effect for AI response
      setStreamingMessageId(data.aiMessage.id);
      setStreamedContent("");
      
      // Simulate streaming by gradually revealing the content
      const fullContent = data.aiMessage.content;
      let currentIndex = 0;
      const chunkSize = 3; // Characters per frame
      
      const streamInterval = setInterval(() => {
        if (currentIndex < fullContent.length) {
          currentIndex = Math.min(currentIndex + chunkSize, fullContent.length);
          setStreamedContent(fullContent.substring(0, currentIndex));
        } else {
          clearInterval(streamInterval);
          setStreamingMessageId(null);
          setStreamedContent("");
        }
      }, 10); // 10ms between chunks for smooth streaming
      
      queryClient.invalidateQueries({
        queryKey: ["/api/questions", currentQuestion?.id, "messages"],
      });
      setChatInput("");
    },
  });

  // Reset tutor tasks when answer is submitted  
  useEffect(() => {
    if (hasSubmittedAnswer && currentQuestion) {
      setShowTutorTasks(true);
    }
  }, [hasSubmittedAnswer, currentQuestion]);
  
  // Clear chat messages when question changes (but not when submitting answer)
  useEffect(() => {
    if (currentQuestion && !hasSubmittedAnswer) {
      // Clear any existing messages for this question when it loads fresh
      queryClient.setQueryData(["/api/questions", currentQuestion.id, "messages"], []);
    }
  }, [currentQuestion?.id]);
  
  // Auto-scroll to bottom when new messages appear
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, streamedContent]);

  const handleAnswerSelect = (answerIndex: number) => {
    if (!hasSubmittedAnswer) {
      setSelectedAnswer(answerIndex);
    }
  };

  const handleSubmitAnswer = () => {
    if (selectedAnswer !== null && !hasSubmittedAnswer) {
      const isCorrect = selectedAnswer === currentQuestion.correctAnswer;
      setScore(prev => ({
        correct: prev.correct + (isCorrect ? 1 : 0),
        total: prev.total + 1
      }));
      setHasSubmittedAnswer(true);
    }
  };

  const handleNextQuestion = () => {
    if (currentQuestionIndex < questions.length - 1) {
      // Clear chat messages for this question when navigating away
      if (currentQuestion) {
        queryClient.setQueryData(["/api/questions", currentQuestion.id, "messages"], []);
      }
      setCurrentQuestionIndex(prev => prev + 1);
      setSelectedAnswer(null);
      setHasSubmittedAnswer(false);
      setShowTutorTasks(true);
    }
  };

  const handlePreviousQuestion = () => {
    if (currentQuestionIndex > 0) {
      // Clear chat messages for this question when navigating away
      if (currentQuestion) {
        queryClient.setQueryData(["/api/questions", currentQuestion.id, "messages"], []);
      }
      setCurrentQuestionIndex(prev => prev - 1);
      setSelectedAnswer(null);
      setHasSubmittedAnswer(false);
      setShowTutorTasks(true);
    }
  };

  const tutorTasks = [
    {
      id: "auto-triage",
      label: "Auto‑Triage",
      short: "Figure out why you missed it, then route to the best tool."
    },
    {
      id: "breakdown", 
      label: "Break It Down",
      short: "Extract clues → map mechanism → pick answer."
    },
    {
      id: "distractor",
      label: "Distractor Dissection", 
      short: "Why your wrong option looked right—and how to avoid it."
    },
    {
      id: "gap-finder",
      label: "Concept Gap Finder",
      short: "Identify and patch the single biggest concept gap."
    },
    {
      id: "strategy",
      label: "Question Strategy Coach",
      short: "Read order, clue weighting, elimination rules, last‑mile heuristic."
    },
    {
      id: "timing",
      label: "Timing & Confidence Calibrator", 
      short: "Timebox, when to mark & move, when to change answers."
    },
    {
      id: "pattern",
      label: "Pattern Splitter",
      short: "Separate look‑alikes with a compact contrast table."
    },
    {
      id: "memory",
      label: "Memory Builder",
      short: "Cloze + application card + 5–7 word mnemonic."
    },
    {
      id: "pimp-mode",
      label: "Pimp Mode",
      short: "Free-response questions to test deep understanding."
    }
  ];

  const handleTutorTaskSelect = (taskId: string) => {
    setShowTutorTasks(false);
    if (!sendMessageMutation.isPending && selectedAnswer !== null) {
      // Create a message that includes the task ID and context
      const isCorrect = selectedAnswer === currentQuestion.correctAnswer;
      const userChoice = String.fromCharCode(65 + selectedAnswer);
      const correctChoice = String.fromCharCode(65 + currentQuestion.correctAnswer);
      
      const taskMessage = {
        taskId,
        userChoice,
        correctChoice,
        isCorrect,
        questionText: currentQuestion.questionText,
        choices: currentQuestion.choices,
        explanation: currentQuestion.explanation
      };
      
      sendMessageMutation.mutate(JSON.stringify(taskMessage));
    }
  };

  const handleSendMessage = () => {
    if (chatInput.trim() && hasSubmittedAnswer && !sendMessageMutation.isPending) {
      sendMessageMutation.mutate(chatInput.trim());
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  if (questionsLoading || !currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin w-8 h-8 border-2 border-medical-blue border-t-transparent rounded-full mx-auto mb-4"></div>
          <p className="text-gray-600">Loading questions...</p>
        </div>
      </div>
    );
  }

  const progressPercentage = ((score.correct / Math.max(score.total, 1)) * 100).toFixed(0);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2">
              <Stethoscope className="text-medical-blue text-xl" />
              <h1 className="text-xl font-bold text-gray-900">MedPrep MCQ</h1>
            </div>
            <div className="hidden md:flex items-center space-x-6 text-sm">
              <span className="text-gray-600">{currentQuestion.category}</span>
              <span className="text-gray-400">•</span>
              <span className="text-gray-600">
                Question {currentQuestionIndex + 1} of {questions.length}
              </span>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <div className="text-right text-sm">
              <div className="text-gray-900 font-medium">Score: {progressPercentage}%</div>
              <div className="text-gray-600">
                {score.correct}/{score.total} correct
              </div>
            </div>
            <Button className="bg-medical-blue text-white hover:bg-medical-blue-dark">
              Settings
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex h-[calc(100vh-80px)]">
        {/* Left Panel - Questions */}
        <div className="w-full lg:w-3/5 bg-white border-r border-gray-200 flex flex-col">
          {/* Question Header */}
          <div className="p-6 border-b border-gray-100">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-3">
                <Badge className="bg-medical-blue text-white px-3 py-1">
                  Question {currentQuestionIndex + 1}
                </Badge>
                <span className="text-gray-600 text-sm">{currentQuestion.category}</span>
              </div>
              <div className="flex items-center space-x-2 text-sm text-gray-600">
                <Clock className="w-4 h-4" />
                <span>Untimed</span>
              </div>
            </div>
          </div>

          {/* Question Content */}
          <div className="flex-1 p-6 overflow-y-auto">
            <div className="space-y-6">
              {/* Question Text */}
              <div className="prose prose-lg max-w-none">
                <p className="text-lg font-medium text-gray-900 leading-relaxed">
                  {currentQuestion.questionText}
                </p>
              </div>

              {/* Answer Choices */}
              <div className="space-y-3">
                {currentQuestion.choices.map((choice, index) => {
                  const isSelected = selectedAnswer === index;
                  const isCorrect = index === currentQuestion.correctAnswer;
                  const isWrong = hasSubmittedAnswer && isSelected && !isCorrect;
                  const shouldShowCorrect = hasSubmittedAnswer && isCorrect;

                  return (
                    <button
                      key={index}
                      onClick={() => handleAnswerSelect(index)}
                      className={`w-full text-left p-4 rounded-xl border-2 transition-all duration-200 ${
                        isWrong
                          ? "border-error-red bg-red-50"
                          : shouldShowCorrect
                          ? "border-success-green bg-green-50"
                          : isSelected
                          ? "border-medical-blue bg-blue-50"
                          : "border-gray-200 hover:border-medical-blue hover:bg-blue-50"
                      } ${hasSubmittedAnswer ? "cursor-default" : "cursor-pointer"}`}
                      disabled={hasSubmittedAnswer}
                      data-testid={`answer-choice-${index}`}
                    >
                      <div className="flex items-start space-x-3">
                        <div
                          className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-sm font-medium ${
                            isWrong
                              ? "border-error-red bg-error-red text-white"
                              : shouldShowCorrect
                              ? "border-success-green bg-success-green text-white"
                              : isSelected
                              ? "border-medical-blue bg-medical-blue text-white"
                              : "border-gray-300 group-hover:border-medical-blue group-hover:text-medical-blue"
                          }`}
                        >
                          {String.fromCharCode(65 + index)}
                        </div>
                        <div className="flex-1">
                          <p className="text-gray-900 font-medium">{choice}</p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Submit Button */}
              {!hasSubmittedAnswer && (
                <div className="pt-6">
                  <Button
                    onClick={handleSubmitAnswer}
                    disabled={selectedAnswer === null}
                    className="bg-medical-blue text-white px-8 py-3 hover:bg-medical-blue-dark shadow-lg"
                    data-testid="submit-answer"
                  >
                    Submit Answer
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Navigation Footer */}
          <div className="p-6 border-t border-gray-100 bg-gray-50">
            <div className="flex items-center justify-between">
              <Button
                variant="ghost"
                onClick={handlePreviousQuestion}
                disabled={currentQuestionIndex === 0}
                className="flex items-center space-x-2 text-gray-600 hover:text-gray-900"
                data-testid="previous-question"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </Button>

              <div className="flex space-x-2">
                {questions.slice(0, 5).map((_, index) => (
                  <div
                    key={index}
                    className={`w-3 h-3 rounded-full ${
                      index === currentQuestionIndex
                        ? "bg-medical-blue"
                        : index < currentQuestionIndex
                        ? "bg-success-green"
                        : "bg-gray-300"
                    }`}
                  />
                ))}
              </div>

              <Button
                variant="ghost"
                onClick={handleNextQuestion}
                disabled={currentQuestionIndex === questions.length - 1}
                className="flex items-center space-x-2 text-gray-600 hover:text-gray-900"
                data-testid="next-question"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Right Panel - AI Chat */}
        <div className="w-full lg:w-2/5 bg-gray-50 flex flex-col">
          {/* Chat Header */}
          <div className="bg-white p-6 border-b border-gray-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-gradient-to-br from-medical-blue to-medical-blue-light rounded-full flex items-center justify-center">
                  <Bot className="text-white w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900">AI Tutor</h3>
                  <p className="text-sm text-gray-600">
                    {hasSubmittedAnswer ? "Active - Ask me anything!" : "Submit your answer first"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowHelpDialog(true)}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                data-testid="tutor-help-button"
                aria-label="Help"
              >
                <HelpCircle className="w-5 h-5 text-gray-600" />
              </button>
            </div>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 p-6 overflow-y-auto space-y-4">
            {!hasSubmittedAnswer ? (
              <div className="flex items-start space-x-3">
                <div className="w-8 h-8 bg-gradient-to-br from-medical-blue to-medical-blue-light rounded-full flex items-center justify-center flex-shrink-0">
                  <Bot className="text-white w-4 h-4" />
                </div>
                <div className="bg-white rounded-2xl rounded-tl-md p-4 shadow-sm max-w-xs">
                  <p className="text-gray-900 text-sm">
                    Hi! I'm your AI tutor. Submit your answer and I'll provide detailed explanations
                    and help you understand the medical concepts.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* Show tutor task buttons initially */}
                {showTutorTasks && chatMessages.length === 0 && (
                  <div className="flex items-start space-x-3">
                    <div className="w-8 h-8 bg-gradient-to-br from-medical-blue to-medical-blue-light rounded-full flex items-center justify-center flex-shrink-0">
                      <Bot className="text-white w-4 h-4" />
                    </div>
                    <div className="bg-white rounded-2xl rounded-tl-md p-4 shadow-sm max-w-md">
                      <p className="text-gray-900 text-sm mb-4">
                        Great! Now I can help you learn. Choose what you'd like me to focus on:
                      </p>
                      <div className="space-y-2">
                        {tutorTasks.map((task, index) => (
                          <button
                            key={task.id}
                            onClick={() => handleTutorTaskSelect(task.id)}
                            className="w-full text-left p-3 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg text-sm text-gray-800 transition-colors duration-200"
                            data-testid={`tutor-task-${task.id}`}
                          >
                            <div className="font-medium text-gray-900">{task.label}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Regular chat messages */}
                {chatMessages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex items-start space-x-3 ${
                      message.role === "user" ? "justify-end" : ""
                    }`}
                  >
                    {message.role === "assistant" && (
                      <div className="w-8 h-8 bg-gradient-to-br from-medical-blue to-medical-blue-light rounded-full flex items-center justify-center flex-shrink-0">
                        <Bot className="text-white w-4 h-4" />
                      </div>
                    )}
                    <div
                      className={`rounded-2xl p-4 shadow-sm ${
                        message.role === "user"
                          ? "bg-medical-blue text-white rounded-tr-md max-w-sm"
                          : "bg-white text-gray-900 rounded-tl-md max-w-2xl"
                      }`}
                    >
                      {message.role === "user" ? (
                        <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                      ) : (
                        <div className="markdown-content prose prose-sm max-w-none">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                              table: ({node, ...props}) => (
                                <div className="overflow-x-auto my-4">
                                  <table className="min-w-full" {...props} />
                                </div>
                              ),
                            }}
                          >
                            {streamingMessageId === message.id ? streamedContent : message.content}
                          </ReactMarkdown>
                          {streamingMessageId === message.id && (
                            <span className="typing-cursor"></span>
                          )}
                        </div>
                      )}
                    </div>
                    {message.role === "user" && (
                      <div className="w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center flex-shrink-0">
                        <User className="text-gray-600 w-4 h-4" />
                      </div>
                    )}
                  </div>
                ))}

                {sendMessageMutation.isPending && (
                  <div className="flex items-start space-x-3">
                    <div className="w-8 h-8 bg-gradient-to-br from-medical-blue to-medical-blue-light rounded-full flex items-center justify-center flex-shrink-0">
                      <Bot className="text-white w-4 h-4" />
                    </div>
                    <div className="bg-white rounded-2xl rounded-tl-md p-4 shadow-sm">
                      <div className="flex space-x-1">
                        <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
                        <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:0.1s]"></div>
                        <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:0.2s]"></div>
                      </div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {/* Chat Input */}
          <div className="p-6 bg-white border-t border-gray-200">
            <div className="relative">
              <Textarea
                placeholder={
                  hasSubmittedAnswer
                    ? "Ask me anything about this question..."
                    : "Submit your answer first to chat"
                }
                rows={3}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={!hasSubmittedAnswer || sendMessageMutation.isPending}
                className="w-full p-4 border border-gray-300 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-medical-blue focus:border-transparent disabled:bg-gray-100 disabled:text-gray-400"
                data-testid="chat-input"
              />
              <Button
                onClick={handleSendMessage}
                disabled={!hasSubmittedAnswer || !chatInput.trim() || sendMessageMutation.isPending}
                className="absolute bottom-3 right-3 bg-medical-blue text-white p-2 hover:bg-medical-blue-dark disabled:opacity-50 disabled:cursor-not-allowed"
                size="sm"
                data-testid="send-message"
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-xs text-gray-500 mt-2">
              {hasSubmittedAnswer
                ? "AI responses may take a few seconds."
                : "Chat will be enabled after you submit your answer."}
            </p>
          </div>
        </div>
      </div>

      {/* Help Dialog */}
      <Dialog open={showHelpDialog} onOpenChange={setShowHelpDialog}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Tutor Task Guide</DialogTitle>
            <DialogDescription>
              Learn about each tutor task and how it can help you master medical concepts
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div className="border-b pb-3">
              <h3 className="font-semibold text-gray-900 mb-1">Auto‑Triage (Not sure where to start?)</h3>
              <p className="text-sm text-gray-600">Quickly analyzes why you missed the question (recall, reasoning, misread, testmanship, or timing) and suggests the best tool to fix it.</p>
            </div>
            
            <div className="border-b pb-3">
              <h3 className="font-semibold text-gray-900 mb-1">Break It Down (step‑by‑step)</h3>
              <p className="text-sm text-gray-600">Walks through the stem systematically: extracts key clues, maps them to pathophysiology, and explains how to choose the correct answer.</p>
            </div>
            
            <div className="border-b pb-3">
              <h3 className="font-semibold text-gray-900 mb-1">Distractor Dissection</h3>
              <p className="text-sm text-gray-600">Shows why your wrong choice looked appealing, contrasts it with the correct answer, and teaches a simple "if X then Y" rule to avoid future traps.</p>
            </div>
            
            <div className="border-b pb-3">
              <h3 className="font-semibold text-gray-900 mb-1">Concept Gap Finder</h3>
              <p className="text-sm text-gray-600">Identifies the single highest‑yield concept you're missing and patches it with a short micro‑lesson, an analogy, and quick checks.</p>
            </div>
            
            <div className="border-b pb-3">
              <h3 className="font-semibold text-gray-900 mb-1">Question Strategy Coach</h3>
              <p className="text-sm text-gray-600">Helps you improve test‑taking skills: what order to read, how to weigh clues, which choices to eliminate, and the best "last‑mile" heuristic.</p>
            </div>
            
            <div className="border-b pb-3">
              <h3 className="font-semibold text-gray-900 mb-1">Timing & Confidence Calibrator</h3>
              <p className="text-sm text-gray-600">Trains pacing and decision‑making: sets a timebox per question, defines when to mark & move, and guides when to trust or change your answer.</p>
            </div>
            
            <div className="border-b pb-3">
              <h3 className="font-semibold text-gray-900 mb-1">Pattern Splitter</h3>
              <p className="text-sm text-gray-600">Separates commonly confused diagnoses or mechanisms with a compact contrast table. Includes one micro‑quiz to reinforce distinctions.</p>
            </div>
            
            <div className="border-b pb-3">
              <h3 className="font-semibold text-gray-900 mb-1">Memory Builder</h3>
              <p className="text-sm text-gray-600">Turns a miss into durable recall aids: a cloze card, an application card, and a sticky mnemonic, with suggested spaced‑repetition intervals.</p>
            </div>
            
            <div>
              <h3 className="font-semibold text-gray-900 mb-1">Pimp Mode</h3>
              <p className="text-sm text-gray-600">Free-response questions that progressively challenge your understanding. No multiple choice - just you and your knowledge, tested like real rounds.</p>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
