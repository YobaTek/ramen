import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = 'Произошла непредвиденная ошибка при работе с данными.';
    if (error?.message) {
      try {
        const parsed = JSON.parse(error.message) as { error?: string };
        if (parsed?.error) {
          if (parsed.error.toLowerCase().includes('permission')) {
            friendly =
              'Недостаточно прав доступа к облачной базе. Проверьте, что вы вошли в аккаунт и подтвердили почту.';
          } else {
            friendly = parsed.error;
          }
        }
      } catch {
        friendly = error.message;
      }
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA] px-4 py-12 text-[#111318] dark:bg-[#0D0F12] dark:text-[#F3F5F8]">
        <div className="w-full max-w-md rounded-2xl border border-[#E4E7EC] bg-white p-6 text-center shadow-sm dark:border-[#232832] dark:bg-[#15181E]">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#D93829]/12 text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F87171]">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-lg font-bold tracking-tight">Что-то пошло не так</h1>
          <p className="mt-2 text-xs leading-relaxed text-[#525866] dark:text-[#949BA8]">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#111318] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2A2F3B] dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Обновить страницу</span>
          </button>
        </div>
      </div>
    );
  }
}
