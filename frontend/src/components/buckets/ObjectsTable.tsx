import {useEffect, useMemo, useRef, useState} from 'react';
import {useNavigate} from 'react-router';
import {Button} from '@/components/ui/button';
import {Checkbox} from '@/components/ui/checkbox';
import {SortableTableHead, Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/ui/table';
import {Tooltip, TooltipContent, TooltipProvider, TooltipTrigger} from '@/components/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {ChevronLeft, ChevronRight, Copy, Download, Eye, FileIcon, FolderIcon, FolderInput, Link2, Loader2, MoreHorizontal, Trash2} from 'lucide-react';
import {Select, SelectOption} from '@/components/ui/select';
import {downloadObject, formatBytes, formatRelativeTime} from '@/lib/file-utils';
import {sortItems} from '@/lib/sort-utils';
import {useSort} from '@/hooks/useSort';
import type {S3Object} from '@/types';

interface ObjectsTableProps {
  bucketName: string;
  objects: S3Object[];
  currentPath: string;
  searchQuery: string;
  filterQuery: string;
  deepSearch: boolean;
  selectedFileKeys: Set<string>;
  selectedFolderKeys: Set<string>;
  isDragActive: boolean;
  isLoading?: boolean;
  isTruncated?: boolean;
  nextContinuationToken?: string;
  itemsPerPage: number;
  onNavigateToFolder: (key: string) => void;
  // Optional so the parent can withhold them when the user lacks delete
  // permission; canDelete (below) is derived from onDeleteObject.
  onDeleteObject?: (object: S3Object) => void;
  onDeleteFolder?: (object: S3Object) => void;
  // Optional actions, withheld when the user lacks the matching permission.
  onCopy?: (object: S3Object) => void;
  onMove?: (object: S3Object) => void;
  onShare?: (object: S3Object) => void;
  onToggleFileSelection: (key: string) => void;
  onToggleFolderSelection: (key: string) => void;
  // Receives the keys of the currently *visible* (filtered) rows so selection
  // stays aligned with what the search is actually showing.
  onSelectAll: (fileKeys: string[], folderKeys: string[]) => void;
  onPageChange: (token?: string) => void;
  onItemsPerPageChange: (count: number) => void;
  initialPageToken?: string;
  initialItemsPerPage?: number;
}

type SortColumn = 'name' | 'size' | 'modified';

export function ObjectsTable({
  bucketName,
  objects,
  currentPath,
  searchQuery,
  filterQuery,
  deepSearch,
  selectedFileKeys,
  selectedFolderKeys,
  isDragActive,
  isLoading = false,
  isTruncated = false,
  nextContinuationToken,
  itemsPerPage,
  onNavigateToFolder,
  onDeleteObject,
  onDeleteFolder,
  onCopy,
  onMove,
  onShare,
  onToggleFileSelection,
  onToggleFolderSelection,
  onSelectAll,
  onPageChange,
  onItemsPerPageChange,
  initialPageToken,
  initialItemsPerPage,
}: ObjectsTableProps) {
  const navigate = useNavigate();
  const canDelete = Boolean(onDeleteObject);
  const { sort, toggleSort } = useSort<SortColumn>(
    { column: 'name', direction: 'asc' },
    { size: 'desc', modified: 'desc' },
  );
  // Store tokens for each page: [undefined (page 1), token1 (page 2), token2 (page 3), ...]
  const [pageTokens, setPageTokens] = useState<(string | undefined)[]>([undefined]);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  // Never read during render, so a ref rather than state.
  const initializedRef = useRef(false);

  // Initialize from URL params on first load
  useEffect(() => {
    if (initializedRef.current) return;
    if (initialItemsPerPage && initialItemsPerPage !== itemsPerPage) {
      onItemsPerPageChange(initialItemsPerPage);
      initializedRef.current = true;
    }
    if (initialPageToken && initialPageToken !== nextContinuationToken) {
      // If we have an initial page token, trigger page change
      onPageChange(initialPageToken);
      initializedRef.current = true;
    }
    if (!initialPageToken && !initialItemsPerPage) {
      initializedRef.current = true;
    }
  }, [initialPageToken, initialItemsPerPage, itemsPerPage, nextContinuationToken, onPageChange, onItemsPerPageChange]);

  const filteredObjects = useMemo(() => {
    // Filter on the debounced query, not the raw input, so the list only
    // updates once typing pauses (matches the debounced server request).
    const query = filterQuery.toLowerCase();
    const filtered = objects.filter((obj) => obj.key.toLowerCase().includes(query));
    // Binary name order matches the byte order Garage pages keys in, so the
    // default name sort keeps every server page in line with its neighbours.
    const sorted = sortItems(
      filtered,
      sort,
      {
        name: (obj) => obj.key.replace(currentPath, '').replace(/\/$/, ''),
        size: (obj) => obj.size,
        modified: (obj) => (obj.lastModified ? new Date(obj.lastModified) : undefined),
      },
      { stringOrder: 'binary' },
    );
    // Folders always stay above files, whatever the sort column.
    return [...sorted.filter((obj) => obj.isFolder), ...sorted.filter((obj) => !obj.isFolder)];
  }, [objects, filterQuery, sort, currentPath]);

  // Reset pagination on path navigation or when a search begins/ends. Search
  // results are a single flat list, so page-token state must not leak across
  // the search/browse boundary. Otherwise, record the next continuation token
  // as it arrives. Both are state adjustments done during render, not effects.
  const resetKey = JSON.stringify([currentPath, searchQuery, deepSearch]);
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey);
    setPageTokens([undefined]);
    setCurrentPageIndex(0);
  } else if (nextContinuationToken && isTruncated) {
    // Only add the token if we don't have it yet
    const nextIndex = currentPageIndex + 1;
    if (nextIndex >= pageTokens.length) {
      const newTokens = [...pageTokens];
      newTokens[nextIndex] = nextContinuationToken;
      setPageTokens(newTokens);
    }
  }

  // Prefix search and normal browsing are server-paginated (query folded into
  // the prefix; continuation tokens for pages). Deep search loads the whole
  // capped result set in one response, so we paginate that on the client by
  // itemsPerPage instead of dumping every match at once.
  const isDeepSearching = deepSearch && searchQuery.trim().length > 0;
  const clientPaginated = isDeepSearching;
  const totalPages = clientPaginated
    ? Math.max(1, Math.ceil(filteredObjects.length / itemsPerPage))
    : 1;
  // Clamp during render (not via a setState effect) so a shrinking result set
  // or a larger page size can't strand us on an out-of-range page.
  const pageIndex = clientPaginated ? Math.min(currentPageIndex, totalPages - 1) : currentPageIndex;
  const pageObjects = clientPaginated
    ? filteredObjects.slice(pageIndex * itemsPerPage, (pageIndex + 1) * itemsPerPage)
    : filteredObjects;
  const hasPrevious = pageIndex > 0;
  const hasNext = clientPaginated ? pageIndex < totalPages - 1 : isTruncated;

  const handleNextPage = () => {
    if (!hasNext) return;
    // Client-paginated (deep search): just advance the slice, no server fetch.
    if (clientPaginated) {
      setCurrentPageIndex(pageIndex + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (nextContinuationToken) {
      const nextIndex = currentPageIndex + 1;
      setCurrentPageIndex(nextIndex);
      onPageChange(nextContinuationToken);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePreviousPage = () => {
    if (!hasPrevious) return;
    if (clientPaginated) {
      setCurrentPageIndex(pageIndex - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const prevIndex = currentPageIndex - 1;
    setCurrentPageIndex(prevIndex);
    onPageChange(pageTokens[prevIndex]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSort = (column: SortColumn) => {
    toggleSort(column);
    // A client-paginated list is re-sorted as a whole, so start again at its
    // first page. Server pages only sort their own rows, so the page stays.
    if (clientPaginated) setCurrentPageIndex(0);
  };

  // Browsing is server-paginated, so a column sort can only reorder the rows
  // of the page on screen. Say so once there is more than one page.
  const pageInfo = isDeepSearching
    ? `Page ${pageIndex + 1} of ${totalPages}, ${filteredObjects.length} match${filteredObjects.length !== 1 ? 'es' : ''}${isTruncated ? ' (capped, narrow the search to see more)' : ''}`
    : `Page ${pageIndex + 1}, ${pageObjects.length} item${pageObjects.length !== 1 ? 's' : ''}${hasPrevious || hasNext ? ', sorted within this page' : ''}`;

  const handleItemsPerPageChange = (value: string) => {
    onItemsPerPageChange(Number(value));
    setPageTokens([undefined]); // Reset to first page
    setCurrentPageIndex(0);
  };

  return (
    <>
      <div className="overflow-x-auto">
        <TooltipProvider>
        <Table>
          <TableHeader>
          <TableRow>
            {canDelete && (
              <TableHead className="w-[50px]">
                <Checkbox
                  // Scope select-all to the rows actually on screen (pageObjects).
                  // In normal/prefix browsing this equals filteredObjects; in
                  // client-paginated deep search it is just the visible page, so
                  // one click never selects hidden matches for a destructive delete.
                  checked={
                    pageObjects.length > 0 &&
                    pageObjects.every(obj =>
                      obj.isFolder ? selectedFolderKeys.has(obj.key) : selectedFileKeys.has(obj.key),
                    )
                  }
                  onCheckedChange={() =>
                    onSelectAll(
                      pageObjects.filter(obj => !obj.isFolder).map(obj => obj.key),
                      pageObjects.filter(obj => obj.isFolder).map(obj => obj.key),
                    )
                  }
                  aria-label="Select all objects"
                />
              </TableHead>
            )}
          <SortableTableHead column="name" sort={sort} onSort={handleSort}>
            Name
          </SortableTableHead>
          <TableHead className="hidden lg:table-cell">Type</TableHead>
          <TableHead className="hidden lg:table-cell">Storage class</TableHead>
          <SortableTableHead column="size" sort={sort} onSort={handleSort} className="hidden sm:table-cell">
            Size
          </SortableTableHead>
          <SortableTableHead column="modified" sort={sort} onSort={handleSort} className="hidden sm:table-cell">
            Modified
          </SortableTableHead>
          <TableHead className="w-[50px]"></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {isLoading ? (
          <TableRow>
            <TableCell colSpan={canDelete ? 7 : 6} className="text-center py-12">
              <div className="flex items-center justify-center gap-2 text-[var(--muted-foreground)]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading objects…</span>
              </div>
            </TableCell>
          </TableRow>
        ) : filteredObjects.length === 0 ? (
          <TableRow>
            <TableCell colSpan={canDelete ? 7 : 6} className="text-center py-12 text-[var(--muted-foreground)]">
              {searchQuery
                ? 'No object name matches this search.'
                : isDragActive
                ? 'Drop files or folders here to upload them.'
                : 'This folder is empty. Drop files here to upload them.'}
            </TableCell>
          </TableRow>
        ) : (
          pageObjects.map((obj) => (
            <TableRow key={obj.key}>
              {canDelete && (
                <TableCell className="w-[50px]">
                  {obj.isFolder ? (
                    <Checkbox
                      checked={selectedFolderKeys.has(obj.key)}
                      onCheckedChange={() => onToggleFolderSelection(obj.key)}
                      aria-label={`Select folder ${obj.key} (deletes its contents recursively)`}
                    />
                  ) : (
                    <Checkbox
                      checked={selectedFileKeys.has(obj.key)}
                      onCheckedChange={() => onToggleFileSelection(obj.key)}
                      aria-label={`Select file ${obj.key}`}
                    />
                  )}
                </TableCell>
              )}
              <TableCell>
                <div className="flex items-center gap-2">
                  {obj.isFolder ? (
                    <FolderIcon className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
                  ) : (
                    <FileIcon className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
                  )}
                  {obj.isFolder ? (
                    <button
                      onClick={() => onNavigateToFolder(obj.key)}
                      className="cursor-pointer whitespace-nowrap font-medium hover:underline hover:decoration-[var(--signal)] hover:decoration-2 hover:underline-offset-4"
                    >
                      {obj.key.replace(currentPath, '').replace(/\/$/, '')}
                    </button>
                  ) : (
                    <button
                      onClick={() => navigate(`/buckets/${bucketName}/objects/${encodeURIComponent(obj.key)}`)}
                      className="cursor-pointer whitespace-nowrap hover:underline hover:decoration-[var(--signal)] hover:decoration-2 hover:underline-offset-4"
                    >
                      {obj.key.replace(currentPath, '')}
                    </button>
                  )}
                </div>
              </TableCell>
              <TableCell className="hidden lg:table-cell">
                <span className="font-mono text-[12.5px] text-[var(--muted-foreground)]">{obj.isFolder ? 'folder' : (obj.contentType || 'application/octet-stream')}</span>
              </TableCell>
              <TableCell className="hidden lg:table-cell">
                {obj.storageClass && (
                  <span className="font-mono text-[12.5px] text-[var(--muted-foreground)]">{obj.storageClass}</span>
                )}
              </TableCell>
              <TableCell className="tabular hidden sm:table-cell">{obj.isFolder ? null : formatBytes(obj.size)}</TableCell>
              <TableCell className="hidden sm:table-cell">
                {obj.lastModified ? (() => {
                  const d = new Date(obj.lastModified);
                  return (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="tabular cursor-default whitespace-nowrap text-[var(--muted-foreground)] underline decoration-dotted decoration-1 underline-offset-4 hover:text-[var(--foreground)]">
                          {d.toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })} {d.toLocaleTimeString('en-GB', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                            hour12: false,
                          })}
                        </div>
                      </TooltipTrigger>
                      <TooltipContent>
                        <div className="space-y-1 min-w-max">
                          <div className="flex gap-3 items-center">
                            <span className="w-20 text-right text-[12px] opacity-70">UTC</span>
                            <span className="text-[12px]">
                              {d.toLocaleString('en-GB', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                                hour12: false,
                                timeZone: 'UTC',
                              })} UTC
                            </span>
                          </div>
                          <div className="flex gap-3 items-center">
                            <span className="w-20 text-right text-[12px] opacity-70">Relative</span>
                            <span className="text-[12px]">
                              {formatRelativeTime(d)}
                            </span>
                          </div>
                          <div className="flex gap-3 items-center">
                            <span className="w-20 text-right text-[12px] opacity-70">Timestamp</span>
                            <span className="font-mono text-[12px]">
                              {d.toISOString()}
                            </span>
                          </div>
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  );
                })() : null}
              </TableCell>
              <TableCell>
                {obj.isFolder ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${obj.key}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => onNavigateToFolder(obj.key)}>
                        <FolderIcon className="h-4 w-4" />
                        Open
                      </DropdownMenuItem>
                      {onCopy && (
                        <DropdownMenuItem onClick={() => onCopy(obj)}>
                          <Copy className="h-4 w-4" />
                          Copy folder…
                        </DropdownMenuItem>
                      )}
                      {onMove && (
                        <DropdownMenuItem onClick={() => onMove(obj)}>
                          <FolderInput className="h-4 w-4" />
                          Move or rename…
                        </DropdownMenuItem>
                      )}
                      {onDeleteFolder && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-[var(--destructive)]"
                            onClick={() => onDeleteFolder(obj)}
                          >
                            <Trash2 className="h-4 w-4" />
                            Delete folder
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                  <DropdownMenu>
                    <DropdownMenuTrigger>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${obj.key}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => navigate(`/buckets/${bucketName}/objects/${encodeURIComponent(obj.key)}`)}>
                        <Eye className="h-4 w-4" />
                        View details
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => downloadObject(bucketName, obj.key)}>
                        <Download className="h-4 w-4" />
                        Download
                      </DropdownMenuItem>
                      {onShare && (
                        <DropdownMenuItem onClick={() => onShare(obj)}>
                          <Link2 className="h-4 w-4" />
                          Share link…
                        </DropdownMenuItem>
                      )}
                      {onCopy && (
                        <DropdownMenuItem onClick={() => onCopy(obj)}>
                          <Copy className="h-4 w-4" />
                          Copy…
                        </DropdownMenuItem>
                      )}
                      {onMove && (
                        <DropdownMenuItem onClick={() => onMove(obj)}>
                          <FolderInput className="h-4 w-4" />
                          Move or rename…
                        </DropdownMenuItem>
                      )}
                      {onDeleteObject && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-[var(--destructive)]"
                            onClick={() => onDeleteObject(obj)}
                          >
                            <Trash2 className="h-4 w-4" />
                            Delete
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
        </TooltipProvider>
      </div>

    {/* Pagination Controls */}
    {(filteredObjects.length > 0 || hasPrevious) && (
      <div className="flex flex-col items-center justify-between gap-3 border-t border-[var(--border)] px-4 py-3 lg:flex-row">
        {/* Items per page selector */}
        <div className="relative z-10 flex items-center gap-2 text-[13px]">
          <span className="text-[var(--muted-foreground)]">Rows per page</span>
          <Select value={itemsPerPage.toString()} onChange={handleItemsPerPageChange}>
            <SelectOption value="10">10</SelectOption>
            <SelectOption value="25">25</SelectOption>
            <SelectOption value="50">50</SelectOption>
            <SelectOption value="100">100</SelectOption>
            <SelectOption value="200">200</SelectOption>
          </Select>
        </div>

        {/* Pagination info and controls */}
        <div className="flex w-full flex-row items-center justify-center gap-2 sm:w-auto sm:gap-4">
          <span
            title={pageInfo}
            className="tabular min-w-0 truncate whitespace-nowrap text-left text-[13px] text-[var(--muted-foreground)]"
          >
            {pageInfo}
          </span>

          <div className="flex shrink-0 items-center justify-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={handlePreviousPage}
              disabled={!hasPrevious}
              aria-label="Previous page"
              title="Previous page"
              className="h-8 shrink-0 whitespace-nowrap"
            >
              <ChevronLeft className="h-4 w-4 shrink-0 mr-0 sm:mr-1" />
              <span className="hidden sm:inline">Previous</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={handleNextPage}
              disabled={!hasNext}
              aria-label="Next page"
              title="Next page"
              className="h-8 shrink-0 whitespace-nowrap"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-4 w-4 shrink-0 ml-0 sm:ml-1" />
            </Button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
