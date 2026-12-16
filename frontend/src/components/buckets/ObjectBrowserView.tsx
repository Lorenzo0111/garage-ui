import {useState} from 'react';
import {useDropzone} from 'react-dropzone';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {ObjectsTable} from './ObjectsTable';
import {CreateDirectoryDialog} from './CreateDirectoryDialog';
import {DeleteObjectDialog} from './DeleteObjectDialog';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {UploadProgress} from './UploadProgress';
import {FolderPlus, Link2, RotateCwIcon, ScanSearch, Search, Trash, Upload} from 'lucide-react';
import {CopyMoveDialog, type CopyMode} from '@/components/objects/CopyMoveDialog';
import {LinkDialog} from '@/components/objects/LinkDialog';
import {cn} from '@/lib/utils';
import {getBreadcrumbs} from '@/lib/file-utils';
import type {S3Object, UploadTask} from '@/types';

interface ObjectBrowserViewProps {
  bucketName: string;
  objects: S3Object[];
  currentPath: string;
  searchQuery: string;
  filterQuery: string;
  deepSearch: boolean;
  isLoading?: boolean;
  isTruncated?: boolean;
  nextContinuationToken?: string;
  itemsPerPage: number;
  onSearchChange: (query: string) => void;
  onDeepSearchChange: (enabled: boolean) => void;
  onNavigateToFolder: (path: string) => void;
  onBackToBuckets?: () => void;
  /** object.read + object.write: copy within or across buckets. */
  canCopy?: boolean;
  /** canCopy + object.delete: move and rename. */
  canMove?: boolean;
  onUploadFiles?: (files: File[]) => Promise<boolean>;
  uploadTasks: UploadTask[];
  onDeleteObject?: (key: string) => Promise<boolean>;
  onDeleteMultipleObjects?: (keys: string[], prefixes?: string[]) => Promise<boolean>;
  onCreateDirectory?: (name: string) => Promise<boolean>;
  onRefresh: () => Promise<void>;
  onPageChange: (token?: string) => void;
  onItemsPerPageChange: (count: number) => void;
  isRefreshing: boolean;
  isNavigating: boolean;
  initialPageToken?: string;
  initialItemsPerPage?: number;
}

export function ObjectBrowserView({
  bucketName,
  objects,
  currentPath,
  searchQuery,
  filterQuery,
  deepSearch,
  isLoading = false,
  isTruncated = false,
  nextContinuationToken,
  itemsPerPage,
  onSearchChange,
  onDeepSearchChange,
  onNavigateToFolder,
  onUploadFiles,
  canCopy = false,
  canMove = false,
  uploadTasks,
  onDeleteObject,
  onDeleteMultipleObjects,
  onCreateDirectory,
  onRefresh,
  onPageChange,
  onItemsPerPageChange,
  isRefreshing,
  isNavigating,
  initialPageToken,
  initialItemsPerPage,
}: ObjectBrowserViewProps) {
  const [showUploadZone, setShowUploadZone] = useState(false);
  const [deleteObjectDialogOpen, setDeleteObjectDialogOpen] = useState(false);
  const [selectedObject, setSelectedObject] = useState<S3Object | null>(null);
  const [createDirDialogOpen, setCreateDirDialogOpen] = useState(false);
  const [selectedFileKeys, setSelectedFileKeys] = useState<Set<string>>(new Set());
  const [selectedFolderKeys, setSelectedFolderKeys] = useState<Set<string>>(new Set());
  // Holds the keys/prefixes awaiting confirmation in the bulk-delete dialog.
  const [pendingDelete, setPendingDelete] = useState<{ keys: string[]; prefixes: string[] } | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [copyTarget, setCopyTarget] = useState<{ key: string; mode: CopyMode } | null>(null);
  const [linkTarget, setLinkTarget] = useState<{ key: string; kind: 'download' | 'upload' } | null>(null);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: async (acceptedFiles, _fileRejections, event) => {
      if (!onUploadFiles) return;

      // Get files with their full paths from DataTransferItems API
      const filesWithPaths: File[] = [];

      // Type cast event to DragEvent to access dataTransfer
      const dragEvent = event as DragEvent;

      if (dragEvent.dataTransfer?.items) {
        // Use DataTransferItemList API to preserve folder structure
        const items = Array.from(dragEvent.dataTransfer.items);
        await Promise.all(items.map(async (item: DataTransferItem) => {
          if (item.kind === 'file') {
            const entry = item.webkitGetAsEntry?.();
            if (entry) {
              await traverseFileTree(entry, '', filesWithPaths);
            }
          }
        }));
      } else {
        // Fallback to standard files
        filesWithPaths.push(...acceptedFiles);
      }

      await onUploadFiles(filesWithPaths.length > 0 ? filesWithPaths : acceptedFiles);
      setShowUploadZone(false);
    },
    noClick: true,
    disabled: !onUploadFiles,
  });

  // Helper function to traverse file/directory tree
  const traverseFileTree = async (item: FileSystemEntry, path: string, files: File[]): Promise<void> => {
    return new Promise((resolve) => {
      if (item.isFile) {
        (item as FileSystemFileEntry).file((file: File) => {
          const fullPath = path + file.name;
          Object.defineProperty(file, 'webkitRelativePath', {
            value: fullPath,
            writable: false
          });
          files.push(file);
          resolve();
        });
      } else if (item.isDirectory) {
        const dirReader = (item as FileSystemDirectoryEntry).createReader();
        dirReader.readEntries(async (entries) => {
          for (const entry of entries) {
            await traverseFileTree(entry, path + item.name + '/', files);
          }
          resolve();
        });
      } else {
        resolve();
      }
    });
  };

  const selectedCount = selectedFileKeys.size + selectedFolderKeys.size;

  const toggleInSet = (set: Set<string>, key: string) => {
    const next = new Set(set);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    return next;
  };

  const handleToggleFileSelection = (key: string) => {
    setSelectedFileKeys(prev => toggleInSet(prev, key));
  };

  const handleToggleFolderSelection = (key: string) => {
    setSelectedFolderKeys(prev => toggleInSet(prev, key));
  };

  // Select/deselect the currently visible (filtered) rows. The table passes the
  // keys it is actually showing so this stays aligned with the search filter
  // instead of operating on the full, unfiltered object list.
  const handleSelectAll = (fileKeys: string[], folderKeys: string[]) => {
    const allVisibleSelected =
      fileKeys.length + folderKeys.length > 0 &&
      fileKeys.every(k => selectedFileKeys.has(k)) &&
      folderKeys.every(k => selectedFolderKeys.has(k));

    if (allVisibleSelected) {
      // Drop only the visible rows, leaving any off-screen selection intact.
      setSelectedFileKeys(prev => {
        const next = new Set(prev);
        fileKeys.forEach(k => next.delete(k));
        return next;
      });
      setSelectedFolderKeys(prev => {
        const next = new Set(prev);
        folderKeys.forEach(k => next.delete(k));
        return next;
      });
    } else {
      setSelectedFileKeys(prev => new Set([...prev, ...fileKeys]));
      setSelectedFolderKeys(prev => new Set([...prev, ...folderKeys]));
    }
  };

  // Open the confirmation dialog for the current multi-selection.
  const handleRequestBulkDelete = () => {
    if (selectedCount === 0) return;
    setPendingDelete({
      keys: Array.from(selectedFileKeys),
      prefixes: Array.from(selectedFolderKeys),
    });
  };

  // Open the confirmation dialog for a single folder (recursive delete).
  const handleDeleteFolder = (folderKey: string) => {
    setPendingDelete({ keys: [], prefixes: [folderKey] });
  };

  const handleConfirmBulkDelete = async () => {
    if (!pendingDelete || !onDeleteMultipleObjects) return;

    setBulkDeleting(true);
    const success = await onDeleteMultipleObjects(pendingDelete.keys, pendingDelete.prefixes);
    setBulkDeleting(false);

    if (success) {
      // Drop the deleted folders/files from the live selection.
      setSelectedFileKeys(prev => {
        const next = new Set(prev);
        pendingDelete.keys.forEach(k => next.delete(k));
        return next;
      });
      setSelectedFolderKeys(prev => {
        const next = new Set(prev);
        pendingDelete.prefixes.forEach(k => next.delete(k));
        return next;
      });
      setPendingDelete(null);
    }
  };

  const handleDeleteObject = async (key: string): Promise<boolean> => {
    if (!onDeleteObject) return false;
    const success = await onDeleteObject(key);
    if (success) {
      setDeleteObjectDialogOpen(false);
      setSelectedObject(null);
    }
    return success;
  };

  const uploadFiles = async (files: File[]) => {
    if (!onUploadFiles) return;
    await onUploadFiles(files);
    setShowUploadZone(false);
  };

  return (
    <div>
      <div className="space-y-4 px-6 py-5 lg:px-8">
        {/* Folder path */}
        {currentPath && (
        <nav aria-label="Folder" className="flex min-w-0 items-center gap-1 overflow-x-auto text-[13.5px]">
          <button
            onClick={() => onNavigateToFolder('')}
            className={cn('shrink-0 rounded-sm px-1 font-mono text-[13px]', currentPath ? 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]' : 'font-medium')}
          >
            {bucketName}
          </button>
          {getBreadcrumbs(currentPath).filter((c) => c.path).map((crumb, index, all) => (
            <span key={crumb.path} className="flex shrink-0 items-center gap-1">
              <span aria-hidden className="text-[var(--muted-foreground)]">/</span>
              <button
                onClick={() => onNavigateToFolder(crumb.path)}
                aria-current={index === all.length - 1 ? 'location' : undefined}
                className={cn(
                  'rounded-sm px-1 font-mono text-[13px]',
                  index === all.length - 1 ? 'font-medium' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
                )}
              >
                {crumb.label}
              </button>
            </span>
          ))}
        </nav>
        )}

        {/* Toolbar */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex flex-1 items-center gap-2 max-w-full sm:max-w-md">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
              <Input
                placeholder={deepSearch ? 'Find names anywhere in this folder and below…' : 'Filter by name prefix…'}
                aria-label="Search objects"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                className="pl-8"
              />
            </div>
            <Button
              type="button"
              variant={deepSearch ? 'primary' : 'secondary'}
              onClick={() => onDeepSearchChange(!deepSearch)}
              aria-pressed={deepSearch}
              aria-label="Deep search"
              title={
                deepSearch
                  ? 'Deep search: ON. Matches names anywhere and descends into subfolders. Scans the bucket, results may be partial on very large buckets. Click for fast prefix search.'
                  : 'Fast prefix search: matches the start of object names in this folder (like the AWS S3 / Cloudflare R2 console). Click to enable deep search (substring + subfolders).'
              }
              className="shrink-0"
            >
              <ScanSearch className="h-4 w-4" />
              <span className="hidden sm:inline">Deep</span>
            </Button>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {onDeleteMultipleObjects && (
              <Button
                onClick={handleRequestBulkDelete}
                disabled={selectedCount === 0}
                title={selectedCount === 0 ? 'Select items to delete' : `Delete ${selectedCount} selected item(s)`}
                aria-label={selectedCount === 0 ? 'Delete selected' : `Delete ${selectedCount} selected`}
                variant="secondary"
                className="flex-1 text-[var(--destructive)] hover:border-[var(--destructive)] sm:flex-initial"
              >
                <Trash className="h-4 w-4" />
                <span className="hidden sm:inline">{selectedCount === 0 ? 'Delete' : `Delete ${selectedCount} item${selectedCount !== 1 ? 's' : ''}`}</span>
              </Button>
            )}
            {onUploadFiles && (
              <Button variant="secondary" onClick={() => setShowUploadZone(!showUploadZone)} className="flex-1 sm:flex-initial" aria-label="Upload" aria-expanded={showUploadZone}>
                <Upload className="h-4 w-4" />
                <span className="hidden sm:inline">Upload</span>
              </Button>
            )}
            {onUploadFiles && (
              <Button
                variant="secondary"
                onClick={() => setLinkTarget({ key: currentPath, kind: 'upload' })}
                className="flex-1 sm:flex-initial"
                title="Let someone without an account upload a file"
                aria-label="Create upload link"
              >
                <Link2 className="h-4 w-4" />
                <span className="hidden sm:inline">Upload link</span>
              </Button>
            )}
            {onCreateDirectory && (
              <Button variant="secondary" onClick={() => setCreateDirDialogOpen(true)} className="flex-1 sm:flex-initial" aria-label="New folder">
                <FolderPlus className="h-4 w-4" />
                <span className="hidden sm:inline">New folder</span>
              </Button>
            )}
            <Button variant="secondary" size="icon" onClick={onRefresh} title="Refresh" aria-label="Refresh" disabled={isRefreshing}>
              <RotateCwIcon className={`h-4 w-4 transition-transform duration-500 ${isRefreshing ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {/* Upload Zone */}
        {onUploadFiles && showUploadZone && uploadTasks.length === 0 && (
          <div
            {...getRootProps()}
            className={cn(
              'rounded-md border-2 border-dashed px-6 py-8 text-center text-[13.5px] transition-colors',
              isDragActive ? 'border-[var(--signal)] bg-[var(--signal-soft)]' : 'border-[var(--input)] bg-[var(--card)]',
            )}
          >
            <input {...getInputProps()} />
            <Upload className="mx-auto mb-2 h-5 w-5 text-[var(--muted-foreground)]" />
            <p>
              Drop files or folders here, or{' '}
              <label htmlFor="file-input" className="cursor-pointer font-medium underline decoration-[var(--signal)] decoration-2 underline-offset-4">
                choose files
              </label>
              {' or '}
              <label htmlFor="folder-input" className="cursor-pointer font-medium underline decoration-[var(--signal)] decoration-2 underline-offset-4">
                a folder
              </label>
              .
            </p>
            <p className="mt-1 text-[12.5px] text-[var(--muted-foreground)]">
              Uploads go to <span className="font-mono">{bucketName}/{currentPath}</span>
            </p>
            <input
              id="file-input"
              type="file"
              multiple
              onChange={(e) => {
                if (e.target.files) {
                  const files = Array.from(e.target.files);
                  uploadFiles(files);
                  e.target.value = '';
                }
              }}
              style={{ display: 'none' }}
            />
            <input
              id="folder-input"
              type="file"
              {...({ webkitdirectory: '', directory: '', mozdirectory: '' } as unknown as React.InputHTMLAttributes<HTMLInputElement>)}
              onChange={(e) => {
                if (e.target.files) {
                  const files = Array.from(e.target.files);
                  uploadFiles(files);
                  e.target.value = '';
                }
              }}
              style={{ display: 'none' }}
            />
          </div>
        )}

        {/* Upload Progress */}
        {uploadTasks.length > 0 && <UploadProgress tasks={uploadTasks} />}

        {/* Objects Table with Drag & Drop */}
        <div
          {...getRootProps()}
          className={cn(
            'relative overflow-visible rounded-md border bg-[var(--card)] transition-colors',
            isDragActive ? 'border-[var(--signal)]' : 'border-[var(--border)]',
          )}
        >
          <input {...getInputProps()} />

          {isDragActive && (
            <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center rounded-md bg-[color-mix(in_srgb,var(--background)_82%,transparent)]">
              <div className="hatch rounded-md border-2 border-dashed border-[var(--signal)] bg-[var(--card)] px-8 py-6 text-center">
                <Upload className="mx-auto mb-2 h-6 w-6" />
                <p className="type-heading text-[16px]">Drop to upload</p>
                <p className="mt-1 font-mono text-[12.5px] text-[var(--muted-foreground)]">{bucketName}/{currentPath}</p>
              </div>
            </div>
          )}

          <ObjectsTable
            bucketName={bucketName}
            objects={objects}
            currentPath={currentPath}
            searchQuery={searchQuery}
            filterQuery={filterQuery}
            deepSearch={deepSearch}
            selectedFileKeys={selectedFileKeys}
            selectedFolderKeys={selectedFolderKeys}
            isDragActive={isDragActive}
            isLoading={isLoading && !isRefreshing && !isNavigating}
            isTruncated={isTruncated}
            nextContinuationToken={nextContinuationToken}
            itemsPerPage={itemsPerPage}
            onNavigateToFolder={onNavigateToFolder}
            onDeleteObject={onDeleteObject ? (obj) => {
              setSelectedObject(obj);
              setDeleteObjectDialogOpen(true);
            } : undefined}
            onDeleteFolder={onDeleteMultipleObjects ? (obj) => handleDeleteFolder(obj.key) : undefined}
            onCopy={canCopy ? (obj) => setCopyTarget({ key: obj.key, mode: 'copy' }) : undefined}
            onMove={canMove ? (obj) => setCopyTarget({ key: obj.key, mode: 'move' }) : undefined}
            onShare={(obj) => setLinkTarget({ key: obj.key, kind: 'download' })}
            onToggleFileSelection={handleToggleFileSelection}
            onToggleFolderSelection={handleToggleFolderSelection}
            onSelectAll={handleSelectAll}
            onPageChange={onPageChange}
            onItemsPerPageChange={onItemsPerPageChange}
            initialPageToken={initialPageToken}
            initialItemsPerPage={initialItemsPerPage}
          />
        </div>
      </div>

      {/* Create Directory Dialog */}
      {onCreateDirectory && (
        <CreateDirectoryDialog
          open={createDirDialogOpen}
          onOpenChange={setCreateDirDialogOpen}
          currentPath={currentPath}
          onCreateDirectory={onCreateDirectory}
        />
      )}

      <CopyMoveDialog
        open={copyTarget !== null}
        onOpenChange={(o) => !o && setCopyTarget(null)}
        bucketName={bucketName}
        sourceKey={copyTarget?.key ?? ''}
        mode={copyTarget?.mode ?? 'copy'}
        onDone={() => void onRefresh()}
      />
      <LinkDialog
        open={linkTarget !== null}
        onOpenChange={(o) => !o && setLinkTarget(null)}
        bucketName={bucketName}
        kind={linkTarget?.kind ?? 'download'}
        objectKey={linkTarget?.key ?? ''}
      />

      {/* Delete Object Dialog */}
      <DeleteObjectDialog
        open={deleteObjectDialogOpen}
        onOpenChange={setDeleteObjectDialogOpen}
        object={selectedObject}
        onDeleteObject={handleDeleteObject}
      />

      {/* Bulk / Folder Delete Confirmation */}
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !bulkDeleting) setPendingDelete(null);
        }}
        title={getBulkDeleteTitle(pendingDelete)}
        description={getBulkDeleteDescription(pendingDelete)}
        confirmLabel="Delete"
        loading={bulkDeleting}
        onConfirm={handleConfirmBulkDelete}
      />
    </div>
  );
}

// Builds a concise title summarising what the bulk-delete dialog will remove.
function getBulkDeleteTitle(pending: { keys: string[]; prefixes: string[] } | null): string {
  if (!pending) return 'Delete items?';
  const { keys, prefixes } = pending;
  const total = keys.length + prefixes.length;
  if (keys.length === 0 && prefixes.length === 1) {
    return 'Delete folder?';
  }
  return `Delete ${total} item${total !== 1 ? 's' : ''}?`;
}

// Spells out the file/folder counts and warns that folders are removed recursively.
function getBulkDeleteDescription(
  pending: { keys: string[]; prefixes: string[] } | null,
): string {
  if (!pending) return '';
  const { keys, prefixes } = pending;
  const parts: string[] = [];
  if (keys.length > 0) {
    parts.push(`${keys.length} file${keys.length !== 1 ? 's' : ''}`);
  }
  if (prefixes.length > 0) {
    parts.push(`${prefixes.length} folder${prefixes.length !== 1 ? 's' : ''}`);
  }
  const summary = parts.join(' and ');

  if (prefixes.length > 0) {
    return `This will permanently delete ${summary}. Every object stored inside the selected folder${
      prefixes.length !== 1 ? 's' : ''
    } will be removed recursively.`;
  }
  return `This will permanently delete ${summary}.`;
}
