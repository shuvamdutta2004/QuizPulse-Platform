// QuizPulse TypeScript Definitions

export interface QuestionOption {
  option: string;
  is_correct: boolean;
}

export interface Question {
  id?: string;
  question: string;
  timeLimit?: number;
  points?: number; // Base points (e.g. 500, 1000, 2000)
  options: string[]; // Dynamic choices (2 to 6 options)
  correctIndices: number[]; // Supports single or multiple correct answers
  correctIndex?: number; // Legacy fallback
}

export interface Quiz {
  id: string;
  title: string;
  description?: string;
  questions: Question[];
}

export interface Player {
  id?: string;
  name: string;
  score: number;
  totalTimeMs?: number;
  answerCount?: number;
  avgTimeMs?: number;
  currentAnswer?: {
    optionIndex: number;
    responseTimeMs: number;
  } | null;
}

export interface LeaderboardEntry {
  name: string;
  score: number;
  avgTimeMs?: number;
  answersCount?: number;
}

export type RoomState = 
  | 'LOBBY'
  | 'QUESTION_ACTIVE'
  | 'ANSWERS_LOCKED'
  | 'ANSWER_REVEALED'
  | 'LEADERBOARD'
  | 'FINISHED';
