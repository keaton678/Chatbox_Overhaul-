# Medical Tutor Application

## Overview

This is a medical education application that provides an interactive learning experience for medical students and professionals. The application presents medical case questions with multiple choice answers and offers an AI-powered tutoring system that provides explanations and allows students to ask follow-up questions about the cases.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript and Vite for fast development and building
- **Routing**: Wouter for lightweight client-side routing
- **UI Components**: Shadcn/ui component library built on Radix UI primitives
- **Styling**: Tailwind CSS with custom CSS variables for theming
- **State Management**: TanStack React Query for server state management
- **Build Tool**: Vite with custom configuration for development and production

### Backend Architecture
- **Runtime**: Node.js with Express.js framework
- **API Design**: RESTful API with structured endpoints for questions and chat functionality
- **Data Layer**: In-memory storage implementation with interface for future database integration
- **Development Server**: Custom Vite middleware integration for hot reloading in development

### Data Storage Solutions
- **Current Implementation**: In-memory storage using Map data structures
- **Database Schema**: Drizzle ORM schema definitions for PostgreSQL with three main entities:
  - Users table for authentication
  - Questions table for medical cases with multiple choice options
  - Chat messages table for AI tutor conversations
- **Migration Support**: Drizzle Kit configuration for database migrations

### Authentication and Authorization
- **Session Management**: Connect-pg-simple for PostgreSQL-backed sessions
- **Future Implementation**: Schema includes user authentication with username/password

### External Service Integrations
- **AI Service**: OpenAI API integration for the AI tutoring functionality
- **Database Provider**: Configured for Neon Database (PostgreSQL-compatible serverless database)
- **Development Tools**: Replit-specific plugins for enhanced development experience

### Key Architectural Decisions

**Monorepo Structure**: The application uses a shared TypeScript codebase with separate client and server directories, allowing for type safety across the full stack while maintaining clear separation of concerns.

**Component-Based UI**: Leverages Shadcn/ui for consistent, accessible components with Radix UI primitives providing robust behavior and Tailwind CSS for styling flexibility.

**Type-Safe API Layer**: Uses Drizzle ORM with Zod validation schemas to ensure type safety from database to frontend, with shared types between client and server.

**Scalable Storage Pattern**: Implements a storage interface pattern that allows for easy migration from in-memory storage to PostgreSQL without changing application logic.

**Development Experience**: Integrates Vite's hot reloading with Express server and includes Replit-specific tooling for cloud development environments.