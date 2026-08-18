// QuizPulse - Environment & Backend Configuration

export const getBackendUrl = (): string => {
  if (typeof window !== 'undefined') {
    const customUrl = localStorage.getItem('QUIZPULSE_CUSTOM_BACKEND_URL');
    if (customUrl) return customUrl;

    if (process.env.NEXT_PUBLIC_SOCKET_URL) {
      return process.env.NEXT_PUBLIC_SOCKET_URL;
    }

    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    return isLocal ? 'http://localhost:8080' : 'https://quizpulse-backend.onrender.com';
  }
  return process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:8080';
};
