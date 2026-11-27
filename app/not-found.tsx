import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { MessageSquare, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-6 bg-zinc-50 dark:bg-zinc-950 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">
        <MessageSquare className="h-7 w-7" />
      </div>
      <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
        404 — Page Not Found
      </h2>
      <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400 max-w-sm">
        The requested page or conversation does not exist or has been removed.
      </p>
      <div className="mt-6">
        <Link href="/">
          <Button className="gap-2 bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">
            <ArrowLeft className="h-4 w-4" />
            <span>Return to Messenger</span>
          </Button>
        </Link>
      </div>
    </div>
  );
}
