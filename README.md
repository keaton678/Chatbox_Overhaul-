# Medical Tutor Chatbox - Integration Guide

## Overview

A production-ready AI chatbox component featuring OpenAI-powered tutoring with 9 specialized coaching modes, real-time streaming responses, and markdown rendering. Built for integration into medical education platforms.

## Core Features

### AI Tutor System ("Plot Bot")
- **9 Specialized Tutoring Modes**: Each mode provides targeted learning interventions
- **Context-Aware Responses**: Maintains conversation history per question
- **Streaming Responses**: Real-time token streaming for ChatGPT-like UX
- **Markdown Support**: Full markdown rendering including tables, lists, and code blocks

### UI Components

#### Chat Interface
- **Message Display**: Auto-scrolling message list with role-based styling
- **Input Area**: Controlled textarea with submit button
- **Streaming Animation**: Smooth word-by-word text appearance
- **Loading States**: Skeleton loaders during API calls
- **Error Handling**: User-friendly error messages

#### Tutor Task Modal
- **Task Selection**: 9 coaching options with descriptions
- **Visual Hierarchy**: Icons and clear typography
- **Responsive Design**: Mobile-friendly layout
- **Help System**: Integrated help dialog with task explanations

## Architecture

### Frontend Stack
```
React 18 + TypeScript
├── TanStack Query v5 (server state)
├── Shadcn/ui (component library)
├── Tailwind CSS (styling)
├── react-markdown (markdown rendering)
└── Wouter (routing)
```

### Backend Stack
```
Node.js + Express
├── OpenAI SDK (AI integration)
├── TypeScript (type safety)
├── Drizzle ORM (schema definitions)
└── In-memory storage (production: PostgreSQL)
```

## API Endpoints

### Chat Operations

#### Send Message to AI
```typescript
POST /api/questions/:questionId/chat
Content-Type: application/json

Body:
{
  "content": string  // User message or JSON task object
}

Response:
{
  "id": string,
  "questionId": string,
  "role": "assistant",
  "content": string,
  "createdAt": Date
}
```

#### Get Chat History
```typescript
GET /api/questions/:questionId/messages

Response:
[
  {
    "id": string,
    "questionId": string,
    "role": "user" | "assistant",
    "content": string,
    "createdAt": Date
  }
]
```

## Integration Guide

### Step 1: Install Dependencies

```bash
# Core dependencies
npm install openai react-markdown remark-gfm @tanstack/react-query

# UI components (if using Shadcn)
npm install @radix-ui/react-dialog @radix-ui/react-scroll-area
npm install class-variance-authority tailwind-merge lucide-react
```

### Step 2: Copy Core Components

Extract these components from `client/src/pages/home.tsx`:

```typescript
// 1. ChatMessage Component (lines 42-103)
const ChatMessage = ({ message, isStreaming, streamingText }) => {
  // Handles markdown rendering and streaming animation
}

// 2. TutorTaskModal Component (lines 222-304)
const TutorTaskModal = ({ tasks, onTaskSelect, open, onOpenChange }) => {
  // Task selection interface
}

// 3. Message handling logic (lines 205-221)
const handleTutorTaskSelect = (taskId) => {
  // Task execution logic
}
```

### Step 3: Set Up Backend Services

```typescript
// server/services/openai.service.ts
import OpenAI from 'openai';

export class OpenAIService {
  private openai: OpenAI;
  
  constructor() {
    this.openai = new OpenAI({ 
      apiKey: process.env.OPENAI_API_KEY 
    });
  }
  
  async getChatResponse(
    systemPrompt: string,
    messages: Array<{role: string, content: string}>,
    maxTokens: number = 1000
  ) {
    const response = await this.openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        { role: "system", content: systemPrompt },
        ...messages
      ],
      max_tokens: maxTokens,
      temperature: 0.7
    });
    
    return response.choices[0].message.content;
  }
}
```

### Step 4: Implement Task System

```typescript
// server/prompts/tutorTasks.ts
export const tutorTasks = {
  'auto-triage': {
    emoji: '🔍',
    prompt: `Diagnose why question was missed...`
  },
  'breakdown': {
    emoji: '🧠',
    prompt: `Extract key clues and map to pathophysiology...`
  },
  // ... other 7 tasks from server/routes.ts lines 66-81
};

export function getTaskPrompt(
  taskId: string, 
  question: any,
  userChoice: string,
  correctChoice: string,
  isCorrect: boolean
): string {
  const basePrompt = `You are Plot Bot...`;
  return basePrompt + tutorTasks[taskId].prompt;
}
```

### Step 5: Integrate Chat Component

```typescript
// In your existing app component
import { ChatPanel } from './components/ChatPanel';
import { useMutation, useQuery } from '@tanstack/react-query';

function YourExistingComponent() {
  const [messages, setMessages] = useState([]);
  const [streamingText, setStreamingText] = useState('');
  
  // Query for chat history
  const { data: chatHistory } = useQuery({
    queryKey: [`/api/questions/${questionId}/messages`],
    enabled: !!questionId
  });
  
  // Mutation for sending messages
  const sendMessage = useMutation({
    mutationFn: async (content: string) => {
      const response = await fetch(
        `/api/questions/${questionId}/chat`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content })
        }
      );
      return response.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({
        queryKey: [`/api/questions/${questionId}/messages`]
      });
    }
  });
  
  return (
    <div className="flex">
      {/* Your existing content */}
      <ChatPanel
        messages={chatHistory}
        onSendMessage={sendMessage.mutate}
        isLoading={sendMessage.isPending}
        streamingText={streamingText}
      />
    </div>
  );
}
```

## Styling Integration

### Required CSS Variables

Add to your global CSS:

```css
:root {
  --primary: 210 40% 98%;
  --primary-foreground: 222.2 47.4% 11.2%;
  --secondary: 210 40% 96.1%;
  --secondary-foreground: 222.2 47.4% 11.2%;
  --muted: 210 40% 96.1%;
  --muted-foreground: 215.4 16.3% 46.9%;
  --accent: 210 40% 96.1%;
  --accent-foreground: 222.2 47.4% 11.2%;
}
```

### Tailwind Configuration

```javascript
// tailwind.config.js
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: 'hsl(var(--primary))',
        secondary: 'hsl(var(--secondary))',
        // ... other color definitions
      }
    }
  }
}
```

## Environment Variables

```env
# Required
OPENAI_API_KEY=your_openai_api_key

# Optional (for production)
DATABASE_URL=postgresql://...
NODE_ENV=production
```

## Migration Checklist

### Backend Migration
- [ ] Copy prompt templates from `server/routes.ts` (lines 46-83)
- [ ] Implement storage interface from `server/storage.ts`
- [ ] Set up OpenAI client configuration
- [ ] Add chat endpoints to your API router
- [ ] Configure CORS for your frontend domain

### Frontend Migration
- [ ] Extract ChatMessage component with markdown support
- [ ] Copy streaming text logic (useEffect for smooth animation)
- [ ] Implement TutorTaskModal with task descriptions
- [ ] Set up TanStack Query provider
- [ ] Add Tailwind CSS classes and animations

### Testing Points
- [ ] Message streaming displays smoothly
- [ ] Markdown tables render correctly
- [ ] Task selection triggers appropriate prompts
- [ ] Chat history persists per question/context
- [ ] Error states handle gracefully

## Performance Optimizations

### Implemented
- **React.memo** on ChatMessage component
- **Virtual scrolling** ready (for 1000+ messages)
- **Debounced typing** indicators
- **Optimistic UI updates** for sent messages

### Recommended
- Implement Redis caching for AI responses
- Add WebSocket support for real-time updates
- Use CDN for static assets
- Enable gzip compression on API responses

## Common Issues & Solutions

### Issue: Streaming text appears choppy
**Solution**: Ensure the streaming useEffect uses 16ms intervals:
```typescript
useEffect(() => {
  const interval = setInterval(() => {
    // streaming logic
  }, 16); // 60fps animation
}, [streamingText]);
```

### Issue: Markdown tables not rendering
**Solution**: Install and configure remark-gfm:
```typescript
import remarkGfm from 'remark-gfm';
<ReactMarkdown remarkPlugins={[remarkGfm]}>
  {content}
</ReactMarkdown>
```

### Issue: Chat history lost on navigation
**Solution**: Use React Query's cache persistence:
```typescript
queryClient.setQueryData(
  [`/api/questions/${questionId}/messages`],
  messages
);
```

## Production Considerations

### Security
- Sanitize user input before sending to OpenAI
- Implement rate limiting on chat endpoints
- Add authentication middleware
- Validate task IDs against whitelist

### Scalability
- Replace in-memory storage with PostgreSQL
- Implement connection pooling for database
- Add horizontal scaling with load balancer
- Cache frequent AI responses

### Monitoring
- Track API response times
- Monitor OpenAI token usage
- Log error rates by endpoint
- Set up alerts for service degradation

## Support & Documentation

### File Structure
```
project/
├── client/
│   ├── src/
│   │   ├── pages/home.tsx      # Main implementation
│   │   ├── lib/queryClient.ts  # React Query setup
│   │   └── components/ui/      # Shadcn components
├── server/
│   ├── routes.ts                # API endpoints & prompts
│   ├── storage.ts               # Storage interface
│   └── index.ts                 # Express server
└── shared/
    └── schema.ts                # Type definitions
```

### Key Files Reference
- **Chat UI Logic**: `client/src/pages/home.tsx` (lines 305-556)
- **Task Prompts**: `server/routes.ts` (lines 46-83)
- **Message Handling**: `server/routes.ts` (lines 87-183)
- **Storage Interface**: `server/storage.ts` (full file)

## License

MIT - See LICENSE file for details