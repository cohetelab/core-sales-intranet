"use client";

import * as React from "react";
import { ExternalLinkIcon, FileTextIcon, Trash2Icon } from "lucide-react";

import type { RecordResult } from "@/components/leads/lead-record-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CONSULT_LIMIT, cleanCell, type FieldKey } from "@/lib/lead-fields";
import { MAX_LABEL_LENGTH, MAX_LINKS, checkProposalUrl, cleanProposalLabel, parseProposals, proposalAddLine, proposalRemoveLine, proposalTitle } from "@/lib/lead-proposal";

// 제안서: 구글 드라이브·노션 등에 있는 제안서의 링크를 고객에 붙여 둔다(여러 개). 파일을 올리지 않고 링크만 저장한다.
// 저장은 시트의 상담 내용 칸에 "(제안서) 이름 | 링크" 줄이 이어서 쌓이는 방식이고, 삭제는 줄을 지우지 않고 "(제안서삭제)" 표시를 쌓는다.
type Raw = Partial<Record<FieldKey, string>>;

export function ProposalLinks({
  consult,
  user,
  onSave,
}: {
  consult: string | undefined; // 시트에서 읽은 상담 내용 원문
  user: string;
  onSave: (changes: Raw, base: Raw) => Promise<RecordResult>;
}) {
  const links = React.useMemo(() => parseProposals(consult), [consult]);
  const [url, setUrl] = React.useState("");
  const [label, setLabel] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null);

  // 상담 내용 칸 끝에 줄을 이어 붙여 저장한다. 열었을 때의 원문(base)을 같이 보내서, 그 사이 다른 사람이 같은 칸을 고쳤으면 서버가 덮어쓰지 않고 알려 준다.
  async function append(line: string, done: string) {
    const existing = cleanCell(consult);
    const next = `${existing ? `${existing}\n` : ""}${line}`;
    if (next.length > CONSULT_LIMIT) {
      setMessage({ ok: false, text: "이 고객의 상담 기록 칸이 가득 찼습니다. 시트에서 오래된 기록을 정리한 뒤 다시 시도해 주세요." });
      return false;
    }
    setSaving(true);
    setMessage(null);
    const res = await onSave({ consult: next }, { consult: existing });
    setSaving(false);
    setMessage(res.ok ? { ok: true, text: done } : { ok: false, text: res.message ?? "저장하지 못했습니다" });
    return res.ok;
  }

  async function add() {
    if (saving) return;
    const checked = checkProposalUrl(url);
    if (!checked.ok) return setMessage({ ok: false, text: checked.error });
    const name = cleanProposalLabel(label);
    if (!name.ok) return setMessage({ ok: false, text: name.error });
    if (links.some((l) => l.url === checked.url && l.label === name.label)) return setMessage({ ok: false, text: "이미 저장된 링크입니다" });
    if (!links.some((l) => l.url === checked.url) && links.length >= MAX_LINKS) return setMessage({ ok: false, text: `제안서는 ${MAX_LINKS}개까지 저장할 수 있습니다` });
    const ok = await append(proposalAddLine(user, checked.url, name.label), "제안서를 저장했습니다");
    if (ok) {
      setUrl("");
      setLabel("");
    }
  }

  async function remove(target: string) {
    if (saving) return;
    setConfirming(null);
    await append(proposalRemoveLine(user, target), "제안서를 삭제했습니다");
  }

  return (
    <section className="space-y-3 rounded-2xl border p-3" aria-label="제안서">
      <h3 className="text-xs font-medium">
        제안서 <span className="font-normal text-muted-foreground">· 링크만 저장합니다(파일은 드라이브·노션에 둡니다) · 구글 시트에 저장됩니다</span>
      </h3>

      {links.length === 0 ? (
        <p className="text-xs text-muted-foreground">저장된 제안서가 없습니다.</p>
      ) : (
        <ul className="space-y-1.5" aria-label="제안서 목록">
          {links.map((l) => {
            const title = proposalTitle(l);
            return (
              <li key={l.url} className="rounded-xl bg-muted/50 px-2.5 py-2" data-proposal={l.url}>
                <div className="flex items-start gap-2">
                  <FileTextIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <a href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`제안서 열기: ${title}`} className="inline-flex max-w-full items-center gap-1 text-xs font-medium text-primary hover:underline">
                      <span className="truncate">{title}</span>
                      <ExternalLinkIcon className="size-3 shrink-0" />
                    </a>
                    <p className="truncate text-[11px] text-muted-foreground" title={l.url}>{l.url}</p>
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      {l.author} · {l.month}.{l.day} {l.time}
                    </p>
                  </div>
                  {confirming === l.url ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button type="button" size="xs" variant="destructive" disabled={saving} onClick={() => void remove(l.url)} aria-label={`제안서 삭제 확인: ${title}`}>
                        삭제
                      </Button>
                      <Button type="button" size="xs" variant="outline" onClick={() => setConfirming(null)}>
                        취소
                      </Button>
                    </div>
                  ) : (
                    <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0" disabled={saving} onClick={() => setConfirming(l.url)} aria-label={`제안서 삭제: ${title}`}>
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="space-y-2">
        <Input value={label} maxLength={MAX_LABEL_LENGTH + 10} onChange={(e) => setLabel(e.target.value)} placeholder="이름(선택) 예: 1차 견적서" aria-label="제안서 이름(선택)" className="h-8 text-xs" />
        <div className="flex gap-2">
          <Input
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setMessage(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void add();
              }
            }}
            placeholder="https://docs.google.com/…"
            aria-label="제안서 링크"
            inputMode="url"
            className="h-8 text-xs"
          />
          <Button type="button" size="sm" className="h-8 shrink-0" disabled={saving || !url.trim()} onClick={() => void add()}>
            {saving ? "저장 중…" : "제안서 추가"}
          </Button>
        </div>
      </div>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-xs text-emerald-700" : "text-xs text-destructive"}>
          {message.text}
        </p>
      )}
    </section>
  );
}
