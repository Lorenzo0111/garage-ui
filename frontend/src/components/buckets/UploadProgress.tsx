import { CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import type { UploadTask } from '@/types';

interface UploadProgressProps {
  tasks: UploadTask[];
}

export function UploadProgress({ tasks }: UploadProgressProps) {
  if (tasks.length === 0) return null;

  const completedCount = tasks.filter(t => t.status === 'completed').length;
  const errorCount = tasks.filter(t => t.status === 'error').length;
  const totalCount = tasks.length;
  const processedCount = completedCount + errorCount;
  const allDone = processedCount === totalCount;

  // Find currently uploading file
  const currentFile = tasks.find(t => t.status === 'uploading');
  const currentFileName = currentFile?.key.split('/').pop() || currentFile?.key || 'Preparing…';

  // File-based progress plus contribution from current upload
  const baseProgress = (processedCount / totalCount) * 100;
  const currentFileContribution = currentFile
    ? (currentFile.progress / 100) * (1 / totalCount) * 100
    : 0;
  const overallProgress = Math.min(baseProgress + currentFileContribution, 100);

  const state = allDone ? (errorCount > 0 ? 'partial' : 'done') : 'running';

  return (
    <div role="status" aria-live="polite" className="rounded-md border border-[var(--border)] bg-[var(--card)] px-4 py-3">
      <div className="flex items-center gap-3">
        {state === 'done' ? (
          <CheckCircle className="h-4 w-4 shrink-0 text-[var(--ok)]" />
        ) : state === 'partial' ? (
          <AlertCircle className="h-4 w-4 shrink-0 text-[var(--warn)]" />
        ) : (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--muted-foreground)]" />
        )}
        <div className="min-w-0 flex-1 text-[13.5px]">
          <span className="font-medium">
            {state === 'running'
              ? `Uploading ${processedCount + 1} of ${totalCount}`
              : state === 'done'
                ? `Uploaded ${totalCount} file${totalCount === 1 ? '' : 's'}`
                : `Uploaded ${completedCount} of ${totalCount}. ${errorCount} failed`}
          </span>
          {state === 'running' && currentFile && (
            <span className="ml-2 truncate font-mono text-[12.5px] text-[var(--muted-foreground)]" title={currentFile.key}>
              {currentFileName}
            </span>
          )}
        </div>
        <span className="type-heading tabular shrink-0 text-[15px]">{Math.round(overallProgress)}%</span>
      </div>
      <div
        className="mt-2.5 h-1.5 w-full overflow-hidden rounded-[1px] bg-[var(--input)]"
        role="progressbar"
        aria-valuenow={Math.round(overallProgress)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Upload progress"
      >
        <div
          className="h-full transition-[width] duration-300 ease-out"
          style={{
            width: `${overallProgress}%`,
            background: state === 'partial' ? 'var(--warn)' : state === 'done' ? 'var(--ok)' : 'var(--signal)',
          }}
        />
      </div>
      {errorCount > 0 && (
        <p className="mt-2 text-[12.5px] text-[var(--destructive)]">
          {errorCount} file{errorCount > 1 ? 's' : ''} could not be uploaded. Check your permissions and the bucket quota, then try again.
        </p>
      )}
    </div>
  );
}
