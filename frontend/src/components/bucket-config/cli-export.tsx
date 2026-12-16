import { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { copyText } from '@/lib/clipboard';

interface CliExportProps {
  title: string;
  /** The aws s3api command, with FILE standing for the JSON file name. */
  command: string;
  json: unknown;
}

/** Shows the configuration as the JSON the AWS CLI accepts, ready to copy. */
export function CliExport({ title, command, json }: CliExportProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<'json' | 'cmd' | null>(null);
  const text = JSON.stringify(json, null, 2);
  const copy = async (what: 'json' | 'cmd', value: string) => {
    if (await copyText(value)) {
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    }
  };
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Terminal /> View as CLI
      </Button>
      <Dialog open={open} onOpenChange={setOpen} size="wide">
        <DialogContent>
          <DialogHeader>
            <div>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>
                Save the JSON to a file to apply the same configuration to another bucket or cluster with the AWS CLI.
              </DialogDescription>
            </div>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[13px] font-medium">Command</span>
                <Button variant="ghost" size="sm" onClick={() => copy('cmd', command)}>
                  {copied === 'cmd' ? <Check /> : <Copy />} {copied === 'cmd' ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-[4px] bg-[var(--rail)] px-3 py-2.5 font-mono text-[12.5px] text-[#e8e8e8] scrollbar-thin">{command}</pre>
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[13px] font-medium">JSON</span>
                <Button variant="ghost" size="sm" onClick={() => copy('json', text)}>
                  {copied === 'json' ? <Check /> : <Copy />} {copied === 'json' ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <pre className="max-h-[50vh] overflow-auto rounded-[4px] border border-[var(--border)] bg-[var(--surface-sunken)] px-3 py-2.5 font-mono text-[12.5px] scrollbar-thin">{text}</pre>
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  );
}
