"use client";

import * as React from "react";
import { ExternalLinkIcon } from "lucide-react";

import { LeadRecordForm, type RecordResult } from "@/components/leads/lead-record-form";
import { ProposalLinks } from "@/components/leads/proposal-links";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatKst } from "@/lib/format";
import { SHEET_STAGE_FLOW, sheetStageOf, STAGE_SHEET_VALUE, type FieldKey } from "@/lib/lead-fields";
import { OWNER_OPTIONS } from "@/lib/sales-reps";
import type { Customer } from "@/lib/types";

// 시트 연동 모드에서 리드를 눌렀을 때 오른쪽에 열리는 상세. (고객 상세 화면은 브라우저 저장 고객만 다룬다)
export function LeadDetailSheet({
  customer,
  row,
  sheetUrl,
  gid,
  raw,
  user,
  onRecord,
  onAssign,
  onSheetStage,
  onClose,
}: {
  customer: Customer | null;
  row?: number;
  sheetUrl: string;
  gid: number;
  raw?: Partial<Record<FieldKey, string>>; // 시트에서 가장 최근 문의 행의 수기 칸 원문
  user: string | null;
  onRecord: (id: string, changes: Partial<Record<FieldKey, string>>, base: Partial<Record<FieldKey, string>>) => Promise<RecordResult>;
  // 담당 영업을 바꾼다(시트의 담당자 칸). 주면 상세 맨 위에 담당자 선택이 보인다.
  onAssign?: (id: string, owner: string) => void | Promise<unknown>;
  // 시트 '단계' 칸의 세부 값(제안서 전달·견적서 전달·계약서 전달·부재중 등)을 그대로 바꾼다. 주면 담당자 아래에 단계 선택이 보인다(종료 고객 제외).
  onSheetStage?: (id: string, value: string) => void | Promise<unknown>;
  onClose: () => void;
}) {
  // 서버가 준 주소라도 구글 시트 주소일 때만 링크로 보여준다.
  const sheetLink =
    customer && row && sheetUrl.startsWith("https://docs.google.com/") ? `${sheetUrl.split("#")[0]}#gid=${gid}&range=A${row}` : null;

  return (
    <Sheet open={customer !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto sm:max-w-md">
        {customer && (
          <>
            <SheetHeader>
              <SheetTitle>{customer.company}</SheetTitle>
              <SheetDescription>
                {customer.category} · 담당 {customer.owner}
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-4 pb-6 text-sm">
              <dl className="grid grid-cols-[5rem_1fr] items-center gap-x-3 gap-y-1.5">
                {onAssign && (
                  <>
                    <dt className="text-muted-foreground">담당자</dt>
                    <dd>
                      <Select value={customer.owner} onValueChange={(v) => void onAssign(customer.id, v)}>
                        <SelectTrigger className="h-8 w-48 text-xs" aria-label="담당자 선택">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(OWNER_OPTIONS.includes(customer.owner) ? OWNER_OPTIONS : [customer.owner, ...OWNER_OPTIONS]).map((o) => (
                            <SelectItem key={o} value={o}>
                              {o}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </dd>
                  </>
                )}
                {onSheetStage && !customer.tags.includes("실패/종료") && (
                  <>
                    <dt className="text-muted-foreground">단계</dt>
                    <dd>
                      <Select value={sheetStageOf(customer.tags) ?? STAGE_SHEET_VALUE[customer.stage]} onValueChange={(v) => void onSheetStage(customer.id, v)}>
                        <SelectTrigger className="h-8 w-48 text-xs" aria-label="시트 단계 선택">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SHEET_STAGE_FLOW.map((o) => (
                            <SelectItem key={o} value={o} disabled={o === "성사" || o === "계약"}>
                              {o === "성사" || o === "계약" ? `${o} (계약 열로 옮겨 입력)` : o}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </dd>
                  </>
                )}
                <dt className="text-muted-foreground">연락처</dt>
                <dd>{customer.phone ? <a href={`tel:${customer.phone}`} className="hover:underline">{customer.phone}</a> : "-"}</dd>
                <dt className="text-muted-foreground">이메일</dt>
                <dd className="break-all">{customer.email ? <a href={`mailto:${customer.email}`} className="hover:underline">{customer.email}</a> : "-"}</dd>
                <dt className="text-muted-foreground">다음 액션</dt>
                <dd>{customer.nextStep ?? "-"}</dd>
                <dt className="text-muted-foreground">문의 접수</dt>
                <dd className="tabular-nums">{formatKst(customer.createdAt)}</dd>
              </dl>
              {customer.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {customer.tags.map((t) => (
                    <Badge key={t} variant="outline" className="h-5 px-1.5 text-[11px] font-normal">
                      {t}
                    </Badge>
                  ))}
                </div>
              )}
              {sheetLink && (
                <a href={sheetLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                  시트에서 이 행 보기 <ExternalLinkIcon className="size-3" />
                </a>
              )}
              {raw && user && <ProposalLinks key={`${customer.id}-proposals`} consult={raw.consult} user={user} onSave={(changes, base) => onRecord(customer.id, changes, base)} />}
              {raw && user && (
                <LeadRecordForm
                  key={customer.id}
                  raw={raw}
                  user={user}
                  showContract={customer.stage === "won" || customer.stage === "proposal"}
                  onSave={(changes, base) => onRecord(customer.id, changes, base)}
                />
              )}
              <div>
                <h3 className="mb-2 text-xs font-medium text-muted-foreground">문의·활동 이력</h3>
                <ol className="space-y-2">
                  {customer.activities
                    .filter((a) => !(raw && user && a.type === "note" && a.summary === "1차 상담 내용"))
                    .map((a) => (
                    <li key={a.id} className="rounded-2xl bg-muted/50 px-3 py-2">
                      <p className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium">{a.summary}</span>
                        <span className="shrink-0 text-muted-foreground tabular-nums">{formatKst(a.at)}</span>
                      </p>
                      {a.detail && <p className="mt-1 text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">{a.detail}</p>}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
