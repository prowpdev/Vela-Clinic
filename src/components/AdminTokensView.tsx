import {
  Check,
  Copy,
  KeyRound,
  Plus,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
  createAdminToken,
  deleteAdminToken,
  setAdminTokenActive,
} from '../services/clinicService';
import type { AdminRole, AdminToken } from '../types/clinic';

interface AdminTokensViewProps {
  uid: string;
  tokens: AdminToken[];
  isSuperAdmin?: boolean;
}

export function AdminTokensView({
  uid,
  tokens,
  isSuperAdmin = false,
}: AdminTokensViewProps) {
  const [label, setLabel] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [tokenRole, setTokenRole] = useState<AdminRole>('admin');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const adminPortalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/admin` : '/admin';
  const customerPortalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/` : '/';

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setCreating(true);
    try {
      await createAdminToken(
        uid,
        label || (tokenRole === 'super_admin' ? 'Super Admin Invite' : 'Clinic Admin Invite'),
        customCode || undefined,
        isSuperAdmin ? tokenRole : 'admin',
      );
      setLabel('');
      setCustomCode('');
      setTokenRole('admin');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate token.');
    } finally {
      setCreating(false);
    }
  };

  const copyText = async (text: string, id?: string) => {
    await navigator.clipboard.writeText(text);
    if (id) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } else {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  return (
    <section className="py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1F51] tracking-tight">
          Admin Registration Tokens
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Generate single-use tokens for clinic administrators{isSuperAdmin ? ' or platform Super Admins' : ''}. Each token is verified in Firestore and locked once claimed.
        </p>
      </div>

      {/* Portal URLs Reference Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-[20px] border border-slate-200 bg-[#F7F9FC] p-4 sm:p-5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Admin Dashboard URL</p>
            <p className="font-mono text-xs sm:text-sm text-[#0B1F51] truncate mt-0.5">
              {adminPortalUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText(adminPortalUrl)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#C5DFFF] text-[#0B1F51] text-xs font-semibold shrink-0 hover:bg-[#b1d2fc]"
          >
            {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedUrl ? 'Copied' : 'Copy URL'}</span>
          </button>
        </div>

        <div className="rounded-[20px] border border-slate-200 bg-[#F7F9FC] p-4 sm:p-5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Customer Portal URL</p>
            <p className="font-mono text-xs sm:text-sm text-[#0B1F51] truncate mt-0.5">
              {customerPortalUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText(customerPortalUrl, 'customer-url')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-slate-200 text-[#0B1F51] text-xs font-semibold shrink-0 hover:bg-slate-100"
          >
            {copiedId === 'customer-url' ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedId === 'customer-url' ? 'Copied' : 'Copy URL'}</span>
          </button>
        </div>
      </div>

      {/* Token Generator Form */}
      <form
        onSubmit={handleGenerate}
        className="rounded-[24px] border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#0B1F51]" />
          <h2 className="font-display text-base font-bold text-[#0B1F51]">
            Issue New Admin Registration Token
          </h2>
        </div>

        {errorMsg && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
            {errorMsg}
          </p>
        )}

        <div
          className={`grid grid-cols-1 ${
            isSuperAdmin ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
          } gap-3 items-end`}
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Staff / Role Label
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Front Desk Manager"
              maxLength={100}
              className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Custom Token Code (optional)
            </label>
            <input
              type="text"
              value={customCode}
              onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
              placeholder="Auto-generated if blank"
              maxLength={64}
              className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3.5 py-2.5 text-sm font-mono uppercase text-[#0B1F51]"
            />
          </div>
          {isSuperAdmin && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Granted Role
              </label>
              <select
                value={tokenRole}
                onChange={(e) => setTokenRole(e.target.value as AdminRole)}
                className="w-full rounded-xl bg-[#F7F9FC] border border-slate-200 px-3.5 py-2.5 text-sm text-[#0B1F51]"
              >
                <option value="admin">Clinic Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
          )}
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#0B1F51] text-white text-xs sm:text-sm font-semibold hover:bg-[#132d6e] disabled:opacity-60 transition-colors min-h-[42px]"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? 'Generating...' : 'Generate Token'}</span>
          </button>
        </div>
      </form>

      {/* Tokens List */}
      <div className="rounded-[24px] border border-slate-200 bg-white overflow-hidden">
        {tokens.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No admin registration tokens created yet. Generate a token above to invite another administrator.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F9FC] border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Token Code</th>
                  <th className="py-3 px-4">Label</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">State</th>
                  <th className="py-3 px-4">Claimed By UID</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {tokens.map((tok) => {
                  const statusLabel = tok.inUse
                    ? 'In Use'
                    : tok.active
                      ? 'Available'
                      : 'Revoked';
                  const statusClass = tok.inUse
                    ? 'bg-slate-100 text-slate-700 border-slate-200'
                    : tok.active
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-red-50 text-red-800 border-red-200';
                  const isSuperToken = tok.tokenRole === 'super_admin';
                  return (
                    <tr key={tok.id} className="hover:bg-[#F7F9FC]/60">
                      <td className="py-3.5 px-4 font-mono text-xs tabular-nums font-semibold text-[#0B1F51] whitespace-nowrap">
                        {tok.tokenCode}
                      </td>
                      <td className="py-3.5 px-4 text-xs sm:text-sm text-[#0B1F51]">
                        {tok.label}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs font-semibold text-[#0B1F51]">
                        {isSuperToken ? 'Super Admin' : 'Clinic Admin'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-md border text-xs font-medium ${statusClass}`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-500 truncate max-w-[160px]">
                        {tok.usedByUid || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {!tok.inUse && tok.active && (
                            <button
                              type="button"
                              onClick={() => copyText(tok.tokenCode, tok.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EAF3FF] text-[#0B1F51] text-xs font-semibold hover:bg-[#C5DFFF]"
                            >
                              {copiedId === tok.id ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedId === tok.id ? 'Copied' : 'Copy'}</span>
                            </button>
                          )}
                          {!tok.inUse && (
                            <button
                              type="button"
                              onClick={() => setAdminTokenActive(tok.id, !tok.active)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50"
                            >
                              <ShieldOff className="w-3.5 h-3.5" />
                              <span>{tok.active ? 'Revoke' : 'Restore'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteAdminToken(tok.id)}
                            aria-label={`Delete token ${tok.tokenCode}`}
                            className="p-1.5 rounded-lg text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
