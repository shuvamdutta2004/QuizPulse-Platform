// QuizPulse - Environment & Backend Configuration

export const getBackendUrl = (): string => {
  if (typeof window !== 'undefined') {
    // 1. Check URL query parameter override (e.g. ?backend=https://your-service.onrender.com)
    const urlParams = new URLSearchParams(window.location.search);
    const queryBackend = urlParams.get('backend');
    if (queryBackend) {
      const sanitized = queryBackend.trim().replace(/\/+$/, '');
      localStorage.setItem('QUIZPULSE_CUSTOM_BACKEND_URL', sanitized);
      return sanitized;
    }

    // 2. Check localStorage override
    const customUrl = localStorage.getItem('QUIZPULSE_CUSTOM_BACKEND_URL');
    if (customUrl && customUrl.trim()) {
      return customUrl.trim().replace(/\/+$/, '');
    }

    // 3. Check Next.js public environment variables
    const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 
                   process.env.NEXT_PUBLIC_SOCKET_URL || 
                   process.env.NEXT_PUBLIC_API_URL;
    if (envUrl && envUrl.trim()) {
      return envUrl.trim().replace(/\/+$/, '');
    }

    // 4. Default fallbacks: localhost for local development, QuizPulse Render service for production
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    return isLocal ? 'http://localhost:8080' : 'https://quizpulse-platform.onrender.com';
  }

  const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 
                 process.env.NEXT_PUBLIC_SOCKET_URL || 
                 process.env.NEXT_PUBLIC_API_URL;
  return (envUrl || 'http://localhost:8080').trim().replace(/\/+$/, '');
};
