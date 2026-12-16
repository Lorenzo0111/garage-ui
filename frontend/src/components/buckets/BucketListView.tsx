import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useMemo } from 'react';
import {
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FolderIcon, Globe, Loader2, MoreHorizontal, Search, Settings, Trash2 } from 'lucide-react';
import { formatBytes, formatCount } from '@/lib/file-utils';
import { formatDate } from '@/lib/utils';
import { useBucketCan } from '@/hooks/usePermissions';
import { useSort } from '@/hooks/useSort';
import { sortItems, type SortValue } from '@/lib/sort-utils';
import type { Bucket } from '@/types';

interface BucketListViewProps {
  buckets: Bucket[];
  searchQuery: string;
  isLoading?: boolean;
  onSearchChange: (query: string) => void;
  onViewBucket: (bucketName: string) => void;
  onOpenSettings: (bucket: Bucket) => void;
  onDeleteBucket: (bucket: Bucket) => void;
  onWebsiteSettings: (bucket: Bucket) => void;
}

type BucketSortColumn = 'name' | 'objects' | 'size' | 'created';

const bucketSortAccessors: Record<BucketSortColumn, (bucket: Bucket) => SortValue> = {
  name: (bucket) => bucket.name,
  // Buckets whose stats could not be loaded have no count or size; leaving
  // them undefined sorts them last instead of passing them off as empty.
  objects: (bucket) => bucket.objectCount,
  size: (bucket) => bucket.size,
  created: (bucket) => new Date(bucket.creationDate),
};

export function BucketListView({
  buckets,
  searchQuery,
  isLoading = false,
  onSearchChange,
  onViewBucket,
  onOpenSettings,
  onDeleteBucket,
  onWebsiteSettings,
}: BucketListViewProps) {
  const canBucket = useBucketCan();
  const { sort, toggleSort } = useSort<BucketSortColumn>(
    { column: 'name', direction: 'asc' },
    { objects: 'desc', size: 'desc', created: 'desc' },
  );
  const filteredBuckets = useMemo(
    () =>
      sortItems(
        buckets.filter((bucket) => bucket.name.toLowerCase().includes(searchQuery.toLowerCase())),
        sort,
        bucketSortAccessors,
      ),
    [buckets, searchQuery, sort],
  );

  return (
    <div className="space-y-4">
      <div className="relative w-full max-w-xs">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
        <Input
          type="search"
          aria-label="Filter buckets by name"
          placeholder="Filter by name"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className="pl-8"
        />
      </div>

      <div className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--card)]">
        <Table>
          <TableHeader>
            <TableRow>
              <SortableTableHead column="name" sort={sort} onSort={toggleSort}>
                Name
              </SortableTableHead>
              <SortableTableHead column="size" sort={sort} onSort={toggleSort} className="w-[26%] min-w-[180px]">
                Size
              </SortableTableHead>
              <SortableTableHead column="objects" sort={sort} onSort={toggleSort} className="hidden text-right md:table-cell">
                Objects
              </SortableTableHead>
              <TableHead className="hidden sm:table-cell">Serves</TableHead>
              <SortableTableHead column="created" sort={sort} onSort={toggleSort} className="hidden lg:table-cell">
                Created
              </SortableTableHead>
              <TableHead className="w-[52px]"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center">
                  <div className="flex items-center justify-center gap-2 text-[var(--muted-foreground)]">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading buckets…</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : filteredBuckets.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-[var(--muted-foreground)]">
                  {searchQuery ? `No bucket name contains "${searchQuery}".` : 'No buckets yet. Create one to start storing objects.'}
                </TableCell>
              </TableRow>
            ) : (
              filteredBuckets.map((bucket) => {
                const quota = bucket.quotas?.maxSize;
                const ratio = quota && bucket.size != null ? Math.min(bucket.size / quota, 1) : null;
                return (
                  <TableRow
                    key={bucket.name}
                    className="cursor-pointer"
                    onClick={() => onViewBucket(bucket.name)}
                  >
                    <TableCell className="max-w-[260px] truncate font-medium">{bucket.name}</TableCell>
                    <TableCell>
                      <div className="tabular whitespace-nowrap">
                        {bucket.size != null ? formatBytes(bucket.size, 1) : <span className="text-[var(--muted-foreground)]">unknown</span>}
                        {quota && <span className="text-[var(--muted-foreground)]"> of {formatBytes(quota, 0)}</span>}
                      </div>
                      {ratio != null && (
                        <div
                          className="mt-1 h-1 w-full max-w-[160px] rounded-[1px] bg-[var(--accent)]"
                          role="meter"
                          aria-label="Share of size quota used"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round(ratio * 100)}
                        >
                          <div
                            className={ratio >= 0.95 ? 'h-1 rounded-[1px] bg-[var(--destructive)]' : ratio >= 0.8 ? 'h-1 rounded-[1px] bg-[var(--warn)]' : 'h-1 rounded-[1px] bg-[var(--foreground)]'}
                            style={{ width: `${Math.max(ratio * 100, 2)}%` }}
                          />
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="tabular hidden text-right md:table-cell" title={bucket.objectCount?.toLocaleString()}>
                      {bucket.objectCount != null ? formatCount(bucket.objectCount) : ''}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {bucket.websiteAccess ? (
                        <Badge variant="neutral">
                          <Globe className="h-3 w-3" />
                          Website
                        </Badge>
                      ) : (
                        <span className="text-[var(--muted-foreground)]">S3 only</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-[var(--muted-foreground)] lg:table-cell">{formatDate(bucket.creationDate)}</TableCell>
                    <TableCell className="py-1">
                      <DropdownMenu>
                        <DropdownMenuTrigger onClick={(e) => e.stopPropagation()}>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${bucket.name}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewBucket(bucket.name); }}>
                            <FolderIcon />
                            Browse objects
                          </DropdownMenuItem>
                          {canBucket(bucket, 'bucket.update') && (
                            <>
                              <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onOpenSettings(bucket); }}>
                                <Settings />
                                Settings
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onWebsiteSettings(bucket); }}>
                                <Globe />
                                Website hosting
                              </DropdownMenuItem>
                            </>
                          )}
                          {canBucket(bucket, 'bucket.delete') && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-[var(--destructive)] [&_svg]:!text-[var(--destructive)]"
                                onClick={(e) => { e.stopPropagation(); onDeleteBucket(bucket); }}
                              >
                                <Trash2 />
                                Delete bucket
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
