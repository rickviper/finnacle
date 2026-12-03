'use client';

import { useState, useEffect, useCallback } from 'react';
import { Upload, FileText, Loader2, CheckCircle, AlertCircle, ChevronDown, ChevronUp, Trash2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { parseCsv, normalizeCsvRow } from '@/lib/csv';

interface Account {
  id: string;
  name: string;
  type: string;
  lastSync: string | null;
  transactionCount: number;
  lastImport: string | null;
}

interface SyncHistoryItem {
  id: string;
  date: string;
  account: string;
  imported: number;
  duplicates: number;
  status: string;
}

function FileUploadZone({ onFileSelect, acceptedTypes, disabled, className }: {
  onFileSelect: (file: File) => void;
  acceptedTypes: string[];
  disabled?: boolean;
  className?: string;
}) {
  const [dragActive, setDragActive] = useState(false);

  const handleDrag = (e: React.DragEvent, active: boolean) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) setDragActive(active);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (disabled) return;
    const file = e.dataTransfer.files[0];
    if (file) onFileSelect(file);
  };

  const handleClick = () => {
    if (disabled) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = acceptedTypes.join(',');
    input.onchange = () => {
      if (input.files?.[0]) onFileSelect(input.files[0]);
    };
    input.click();
  };

  return (
    <div
      className={`
        border-2 border-dashed rounded-lg p-8 text-center transition-colors cursor-pointer
        ${dragActive ? 'border-primary bg-primary/5' : 'border-input hover:border-primary/50'}
        ${disabled ? 'opacity-50 cursor-not-allowed' : ''}
        ${className || ''}
      `}
      onDragEnter={e => handleDrag(e, true)}
      onDragLeave={e => handleDrag(e, false)}
      onDragOver={e => handleDrag(e, true)}
      onDrop={handleDrop}
      onClick={handleClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') handleClick(); }}
    >
      <Upload className="mx-auto h-12 w-12 text-muted-foreground" />
      <p className="mt-4 text-lg font-medium text-foreground">
        {dragActive ? 'Drop the file here…' : 'Drag & drop a CSV file, or click to select'}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        Accepted: {acceptedTypes.join(', ')} • Max 10MB
      </p>
    </div>
  );
}

export default function SyncPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [syncHistory, setSyncHistory] = useState<SyncHistoryItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedAccount, setSelectedAccount] = useState('');
  const [previewData, setPreviewData] = useState<Array<Record<string, string>> | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    imported: number;
    duplicates: number;
    skipped?: number;
    errors?: Array<{ row: number; message: string }>;
    message: string;
  } | null>(null);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  // Memoized so the effect below does not re-run on every render
  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/sync/status');
      if (res.ok) {
        const data = await res.json();
        setAccounts(data.accounts || []);
        setSyncHistory(data.history || []);
      } else {
        toast({ title: 'Error', description: 'Failed to load sync data', variant: 'destructive' });
      }
    } catch (error) {
      console.error('Failed to fetch sync data:', error);
      toast({ title: 'Error', description: 'Failed to load sync data', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleFileSelect = (file: File) => {
    if (!file.name.endsWith('.csv')) {
      toast({ title: 'Invalid file', description: 'Please select a CSV file', variant: 'destructive' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: 'File too large', description: 'Maximum file size is 10MB', variant: 'destructive' });
      return;
    }

    setSelectedFile(file);
    setImportResult(null);

    // The preview uses the exact parser the import runs, so quoted commas
    // and embedded newlines look the same on both sides.
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const table = parseCsv(text);
      const rows = Array.from({ length: Math.min(5, table.rows.length) }, (_, idx) => {
        const normalized = normalizeCsvRow(table, idx);
        // Show the canonical fields so the preview matches what will import.
        return {
          Date: normalized.date,
          Merchant: normalized.merchant,
          Amount: normalized.amount,
          Category: normalized.category,
          Notes: normalized.notes,
          Pending: normalized.pending,
        };
      });
      setPreviewData(rows);
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!selectedFile || !selectedAccount) {
      toast({ title: 'Missing info', description: 'Please select a file and account', variant: 'destructive' });
      return;
    }

    setImporting(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('accountId', selectedAccount);

      const res = await fetch('/api/sync/import', {
        method: 'POST',
        body: formData,
      });

      const result = await res.json();

      if (res.ok) {
        setImportResult(result);
        toast({ title: 'Import complete', description: result.message });
        setSelectedFile(null);
        setPreviewData(null);
        fetchData(); // Refresh accounts to show updated counts
      } else {
        setImportResult(null);
        toast({ title: 'Import failed', description: result.error, variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to import transactions', variant: 'destructive' });
    } finally {
      setImporting(false);
    }
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    setPreviewData(null);
    setImportResult(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">CSV Import</h1>
          <p className="text-sm text-muted-foreground">Import transactions from a CSV file exported by your bank</p>
        </div>
        <Button variant="outline" onClick={fetchData} disabled={loading}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Refresh
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Import Transactions</CardTitle>
          <CardDescription>Upload a CSV export from your bank. We&apos;ll auto-categorize using your rules and skip duplicates.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : accounts.length === 0 ? (
            <div className="text-center py-8">
              <FileText className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-medium text-foreground">No accounts found</h3>
              <p className="mt-2 text-muted-foreground">Create an account first to import transactions.</p>
              <Button asChild className="mt-4">
                <a href="/dashboard/accounts">Add Account</a>
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="account">Account</Label>
                  <Select value={selectedAccount} onValueChange={setSelectedAccount}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select account" /></SelectTrigger>
                    <SelectContent>
                      {accounts.map(acc => (
                        <SelectItem key={acc.id} value={acc.id}>{acc.name} ({acc.type})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <FileUploadZone
                onFileSelect={handleFileSelect}
                acceptedTypes={['.csv']}
                disabled={importing}
              />

              {selectedFile && (
                <div className="space-y-4 p-4 border rounded-lg bg-secondary/40">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <FileText className="h-8 w-8 text-muted-foreground" />
                      <div>
                        <p className="font-medium text-foreground">{selectedFile.name}</p>
                        <p className="text-sm text-muted-foreground">{(selectedFile.size / 1024).toFixed(1)} KB</p>
                      </div>
                    </div>
                    <Button variant="ghost" size="icon" onClick={handleRemoveFile} aria-label={`Remove selected file ${selectedFile.name}`}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  {previewData && previewData.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="font-medium">Preview (first 5 rows)</h4>
                        <Button variant="ghost" size="sm" onClick={() => setPreviewExpanded(!previewExpanded)}>
                          {previewExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </Button>
                      </div>
                      {previewExpanded && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="text-left text-muted-foreground border-b">
                                {Object.keys(previewData[0]).map(key => (
                                  <th key={key} className="pb-2 px-3">{key}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {previewData.map((row, i) => (
                                <tr key={i} className="border-b last:border-0">
                                  {Object.values(row).map((val, j) => (
                                    <td key={j} className="py-2 px-3">{val}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  <Button
                    onClick={handleImport}
                    disabled={importing || !selectedAccount || !selectedFile}
                    className="w-full"
                    size="lg"
                  >
                    {importing ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Importing…
                      </>
                    ) : (
                      'Import Transactions'
                    )}
                  </Button>

                  {importResult && (
                    <div className={`p-4 rounded-lg ${importResult.imported > 0 ? 'bg-pill-positive-bg text-pill-positive-ink' : 'bg-pill-warning-bg text-pill-warning-ink'}`}>
                      <div className="flex items-center gap-2">
                        {importResult.imported > 0 ? (
                          <CheckCircle className="h-5 w-5" />
                        ) : (
                          <AlertCircle className="h-5 w-5" />
                        )}
                        <div>
                          <p className="font-medium">{importResult.message}</p>
                          <p className="text-sm opacity-80">
                            Imported: {importResult.imported} • Duplicates skipped: {importResult.duplicates}
                            {typeof importResult.skipped === 'number' && importResult.skipped > 0
                              ? ` • Rows with errors: ${importResult.skipped}`
                              : ''}
                          </p>
                        </div>
                      </div>
                      {importResult.errors && importResult.errors.length > 0 && (
                        <ul className="mt-3 space-y-1 text-sm text-negative">
                          {importResult.errors.map((err) => (
                            <li key={err.row}>{err.message}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Sync History</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : syncHistory.length === 0 ? (
            <div className="text-center py-8">
              <FileText className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-medium text-foreground">No sync history yet</h3>
              <p className="mt-2 text-muted-foreground">Import a CSV file to see your sync history here.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {syncHistory.map(sync => (
                <div key={sync.id} className="flex flex-col gap-3 rounded-lg border p-4 hover:bg-secondary/50 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="shrink-0 rounded-lg bg-secondary p-2">
                      <FileText className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{sync.account}</p>
                      <p className="text-sm text-muted-foreground">{format(new Date(sync.date), 'MMM d, yyyy')}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-12 text-sm sm:justify-end sm:pl-0">
                    <span className="text-muted-foreground">Imported: <span className="num font-medium text-foreground">{sync.imported}</span></span>
                    <span className="text-muted-foreground">Duplicates: <span className="num font-medium text-foreground">{sync.duplicates}</span></span>
                    <Badge
                      variant={sync.status === 'success' ? 'success' : sync.status === 'partial' ? 'warning' : 'info'}
                      className="text-xs capitalize"
                    >
                      {sync.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}