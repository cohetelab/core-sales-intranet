"use client";

import * as React from "react";
import { GripVerticalIcon, RefreshCw, SearchIcon } from "lucide-react";

import { CloseDialog } from "@/components/leads/close-dialog";
import { ContractDialog } from "@/components/leads/contract-dialog";
import { LeadDetailSheet } from "@/components/leads/lead-detail-sheet";
import { ColumnWarning } from "@/components/column-warning";
import { MineChip, useMyOnly } from "@/components/my-filter";
import type { SheetLeads } from "@/components/sheet-leads-provider";
import { StatGrid, type Stat } from "@/components/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateTime, formatKRW, formatKst } from "@/lib/format";
import { closeReasonOf } from "@/lib/lead-closed";
import { contractAmountOf, sheetStageOf, STAGE_SHEET_VALUE } from "@/lib/lead-fields";
import { STAGE_LABEL, STAGE_ORDER } from "@/lib/mock-data";
import { OWNER_OPTIONS, UNASSIGNED } from "@/lib/sales-reps";
import type { Customer, DealStage } from "@/lib/types";
import { cn } from "@/lib/utils";

// 구글 시트가 원본인 파이프라인. 카드는 시트의 문의(고객 단위)이고, 드래그하면 시트의 '단계' 칸에 기록된다.
// 시트에는 월 금액이 없어서 금액 대신 건수와 계약 금액 합계를 보여 준다.

const PAGE = 30; // 열마다 처음 보여 줄 카드 수(리드가 수백 건이라 전부 그리지 않는다)
const FAILED_TAG = "실패/종료";

// 칸반 열: 4단계 + 종료. 종료 열에는 시트의 단계가 '실패/종료'인 고객이 모인다(종료 처리한 고객은 이 열에서 다시 살릴 수 있다).
type ColumnId = DealStage | "closed";
const COLUMN_LABEL: Record<ColumnId, string> = { ...STAGE_LABEL, closed: "종료" };
const COLUMN_ORDER: ColumnId[] = [...STAGE_ORDER, "closed"];

const STAGE_DOT: Record<ColumnId, string> = {
  lead: "bg-muted-foreground",
  discovery: "bg-blue-500",
  proposal: "bg-amber-500",
  won: "bg-emerald-500",
  closed: "bg-red-400",
};

const ownerLabel = (owner: string) => owner.match(/\(([^)]+)\)/)?.[1] ?? owner.slice(0, 2);

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-2xl px-3 text-xs ring-1 ring-foreground/10 transition-colors",
        active ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"
      )}
    >
      {children}
    </button>
  );
}

function DealCard({
  c,
  saving,
  onOpen,
  onDragStart,
  onDragEnd,
}: {
  c: Customer;
  saving: boolean;
  onOpen: (id: string) => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
}) {
  const amount = contractAmountOf(c.tags);
  // 시트 '단계' 칸의 세부 값(제안서 전달·부재중 등)은 열 이름과 다를 때만 카드에 따로 보여 준다.
  const sub = sheetStageOf(c.tags);
  const subLabel = !c.tags.includes(FAILED_TAG) && sub && sub !== STAGE_SHEET_VALUE[c.stage] ? sub : null;
  const recontact = c.tags.find((t) => t.startsWith("재문의"));
  const closed = c.tags.includes(FAILED_TAG);
  // 종료 카드에는 종료 사유(상담 기록에 남긴 것)를 보여 준다
  const closeReason = closed ? closeReasonOf(c.activities.find((a) => a.type === "note" && a.summary === "1차 상담 내용")?.detail) : null;
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", c.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStart(c.id);
      }}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(c.id)}
      role="button"
      tabIndex={0}
      aria-label={`${c.company} 카드`}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen(c.id);
      }}
      className={cn(
        "group cursor-grab rounded-lg border-l-2 bg-card p-3 transition-colors active:cursor-grabbing",
        closed
          ? "border border-l-red-300 bg-muted/40 opacity-80 hover:bg-muted/60"
          : c.stage === "won"
            ? "border border-l-lime-400 bg-lime-300/20 hover:bg-lime-300/30 dark:bg-lime-400/10 dark:hover:bg-lime-400/15"
            : "border border-l-transparent hover:bg-accent/40"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium">{c.company}</p>
        <div className="flex shrink-0 items-center gap-1">
          {saving && (
            <span role="status" className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <RefreshCw className="size-3 animate-spin" /> 저장 중
            </span>
          )}
          <Badge variant="outline" className="text-[10px]">
            {c.category.split("·")[0].trim()}
          </Badge>
          <GripVerticalIcon className="size-3.5 text-muted-foreground/40 opacity-0 transition-opacity group-hover:opacity-100" />
        </div>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{c.phone || "-"}</p>
      <p className="text-[11px] text-muted-foreground tabular-nums">{formatKst(c.createdAt)}</p>
      {(recontact || amount > 0 || closed || subLabel) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {closed && (
            <Badge variant="outline" className="h-4 px-1.5 text-[10px] font-normal text-red-700">
              종료{closeReason ? ` · ${closeReason}` : ""}
            </Badge>
          )}
          {subLabel && (
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal" aria-label={`시트 단계 ${subLabel}`}>
              {subLabel}
            </Badge>
          )}
          {recontact && (
            <Badge variant="outline" className="h-4 px-1.5 text-[10px] font-normal">
              {recontact}
            </Badge>
          )}
          {amount > 0 && <span className="text-xs font-semibold tabular-nums">{formatKRW(amount)}</span>}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{c.nextStep ? `→ ${c.nextStep}` : ""}</p>
        <span
          className={cn(
            "flex h-6 shrink-0 items-center justify-center rounded-full px-2 text-[10px] font-medium",
            c.owner === UNASSIGNED ? "bg-amber-100 text-amber-800" : "bg-muted text-muted-foreground"
          )}
        >
          {c.owner === UNASSIGNED ? "미배정" : ownerLabel(c.owner)}
        </span>
      </div>
    </div>
  );
}

function Column({
  stage,
  items,
  limit,
  onMore,
  savingIds,
  draggingId,
  onOpen,
  onDragStart,
  onDragEnd,
  onDropCustomer,
}: {
  stage: ColumnId;
  items: Customer[];
  limit: number;
  onMore: () => void;
  savingIds: ReadonlySet<string>;
  draggingId: string | null;
  onOpen: (id: string) => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDropCustomer: (id: string, stage: ColumnId) => void;
}) {
  const [isOver, setIsOver] = React.useState(false);
  const draggingIntoOtherStage = draggingId != null && !items.some((i) => i.id === draggingId);
  const shown = items.slice(0, limit);
  const contractTotal = stage === "won" ? items.reduce((s, c) => s + contractAmountOf(c.tags), 0) : 0;

  return (
    <Card
      className={cn("min-w-[18rem] flex-1 snap-start shadow-xs transition-colors", isOver && draggingIntoOtherStage && "ring-2 ring-primary/50")}
      data-stage={stage}
      onDragOver={(e) => {
        if (!draggingId) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setIsOver(true);
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsOver(false);
        const id = e.dataTransfer.getData("text/plain");
        if (id) onDropCustomer(id, stage);
      }}
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <span className={`size-2 rounded-full ${STAGE_DOT[stage]}`} />
          {COLUMN_LABEL[stage]}
        </CardTitle>
        <CardAction className="flex items-center gap-1.5">
          <Badge variant="secondary" className="font-normal" aria-label={`${COLUMN_LABEL[stage]} ${items.length}건`}>
            {items.length}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        <p className="mb-2 text-xs text-muted-foreground">
          {stage === "won" ? `계약 금액 합계 ${formatKRW(contractTotal)}` : items.length > limit ? `최근 ${limit}건 표시 · 전체 ${items.length}건` : stage === "closed" ? `${items.length}건 · 다른 열로 옮기면 종료 해제` : `${items.length}건`}
        </p>
        <div className="min-h-16 space-y-2">
          {items.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">{isOver && draggingIntoOtherStage ? "여기로 이동" : "없음"}</p>
          ) : (
            shown.map((c) => <DealCard key={c.id} c={c} saving={savingIds.has(c.id)} onOpen={onOpen} onDragStart={onDragStart} onDragEnd={onDragEnd} />)
          )}
          {items.length > limit && (
            <Button variant="ghost" size="sm" className="w-full text-xs" onClick={onMore}>
              더 보기 (+{Math.min(PAGE, items.length - limit)})
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function SheetPipeline({ sheet }: { sheet: SheetLeads }) {
  const [query, setQuery] = React.useState("");
  const [ownerState, setOwner] = React.useState("all");
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [draggingId, setDraggingId] = React.useState<string | null>(null);
  const [blockNote, setBlockNote] = React.useState<string | null>(null);
  // 카드를 계약 열로 옮기면 바로 옮기지 않고 계약 전환 창(금액·성사 이유)을 먼저 띄운다. 확인하면 계약 전환으로 처리된다.
  const [pendingContract, setPendingContract] = React.useState<{ id: string; company: string } | null>(null);
  // 카드를 종료 열로 옮기면 종료 처리 창(종료 사유)을 먼저 띄운다.
  const [pendingClose, setPendingClose] = React.useState<{ id: string; company: string } | null>(null);
  const [mine, setMine] = useMyOnly();
  // '내 리드만'이 켜져 있으면 로그인한 사람의 담당으로 본다(다른 담당 칩을 누르면 꺼진다).
  const owner = mine && sheet.user ? sheet.user : ownerState;

  const [limits, setLimits] = React.useState<Record<ColumnId, number>>({ lead: PAGE, discovery: PAGE, proposal: PAGE, won: PAGE, closed: PAGE });

  // 진행 중 고객(실패/종료 제외)은 4단계 열에, 종료한 고객은 종료 열에 보인다.
  const active = React.useMemo(() => sheet.customers.filter((c) => !c.tags.includes(FAILED_TAG)), [sheet.customers]);
  const closedAll = React.useMemo(() => sheet.customers.filter((c) => c.tags.includes(FAILED_TAG)), [sheet.customers]);

  const matches = React.useCallback(
    (c: Customer) => {
      if (owner !== "all" && c.owner !== owner) return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      const qd = q.replace(/\D/g, "");
      return c.company.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || (qd.length >= 3 && c.phone.replace(/\D/g, "").includes(qd));
    },
    [owner, query]
  );
  const filtered = React.useMemo(() => active.filter(matches), [active, matches]);
  const closedFiltered = React.useMemo(() => closedAll.filter(matches), [closedAll, matches]);

  const byStage = React.useMemo(
    () =>
      COLUMN_ORDER.map((stage) => ({
        stage,
        items: (stage === "closed" ? closedFiltered : filtered.filter((c) => c.stage === stage)).slice().sort((a, b) => (a.lastActivityAt < b.lastActivityAt ? 1 : -1)),
      })),
    [filtered, closedFiltered]
  );
  const count = (stage: ColumnId) => byStage.find((b) => b.stage === stage)?.items.length ?? 0;
  const won = byStage.find((b) => b.stage === "won")?.items ?? [];
  const contractSum = won.reduce((s, c) => s + contractAmountOf(c.tags), 0);
  const recorded = won.filter((c) => contractAmountOf(c.tags) > 0).length;
  const open = count("lead") + count("discovery") + count("proposal");

  const stats: Stat[] = [
    { label: "진행 중 딜", value: `${open.toLocaleString("ko-KR")}건`, footerTitle: `리드 ${count("lead")} · 상담 ${count("discovery")} · 제안 ${count("proposal")}` },
    { label: "제안 단계", value: `${count("proposal").toLocaleString("ko-KR")}건`, badge: count("proposal") > 0 ? { text: "클로징 임박", tone: "warning" } : undefined },
    { label: "계약 금액 합계", value: formatKRW(contractSum), footerTitle: `계약 ${won.length}건 중 금액 기재 ${recorded}건` },
  ];

  const ownerCount = (o: string) => active.filter((c) => (o === "all" ? true : c.owner === o)).length;
  const detail = detailId ? (sheet.customers.find((c) => c.id === detailId) ?? null) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="mt-1 text-sm text-muted-foreground">
          리드 → 상담 → 제안 → 계약 · 카드를 드래그해서 단계를 옮기면 시트의 &lsquo;단계&rsquo; 칸에 기록됩니다
        </p>
        <Button variant="outline" className="h-9 py-2" disabled={sheet.refreshing} onClick={() => void sheet.refresh()}>
          <RefreshCw className={`size-3.5 ${sheet.refreshing ? "animate-spin" : ""}`} /> 새로고침
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          구글 시트 연동 · 시트가 원본입니다
        </span>
        {sheet.fetchedAt && <span>· 마지막 확인 {formatDateTime(sheet.fetchedAt)}</span>}
        <span>· 30초마다 새로 확인</span>
        {sheet.user && <span>· {sheet.user}</span>}
        {sheet.savingIds.size > 0 ? (
          <span role="status" className="font-medium text-foreground">· 시트에 저장하는 중…</span>
        ) : sheet.savedAt ? (
          <span role="status" className="font-medium text-emerald-700">· ✓ 시트에 저장했습니다 ({formatKst(sheet.savedAt)})</span>
        ) : null}
      </div>

      {sheet.notice && (
        <div
          role="alert"
          className={cn(
            "flex items-start justify-between gap-3 rounded-2xl px-3 py-2 text-xs",
            sheet.notice.kind === "error" ? "bg-destructive/10 text-destructive" : "bg-muted text-foreground"
          )}
        >
          <span>{sheet.notice.text}</span>
          <button type="button" onClick={sheet.dismissNotice} className="shrink-0 underline">
            닫기
          </button>
        </div>
      )}

      <ColumnWarning missing={sheet.missing} />

      {blockNote && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-2xl bg-muted px-3 py-2 text-xs text-foreground">
          <span>{blockNote}</span>
          <button type="button" onClick={() => setBlockNote(null)} className="shrink-0 underline">
            닫기
          </button>
        </div>
      )}

      <StatGrid stats={stats} className="grid-cols-1 @xl/main:grid-cols-3" />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="상호·연락처·이메일 검색"
            aria-label="딜 검색"
            className="h-8 w-60 pl-8 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="담당 필터">
          {sheet.user && (
            <MineChip
              active={owner === sheet.user}
              count={ownerCount(sheet.user)}
              onClick={() => {
                const on = owner !== sheet.user;
                setMine(on);
                setOwner(on ? (sheet.user as string) : "all");
              }}
            />
          )}
          {(["all", ...OWNER_OPTIONS] as string[]).map((o) => (
            <Chip key={o} active={owner === o} onClick={() => { setMine(o === sheet.user); setOwner(o); }}>
              {o === "all" ? "전체 담당" : o}
              <span className="tabular-nums opacity-70">{ownerCount(o).toLocaleString("ko-KR")}</span>
            </Chip>
          ))}
        </div>
      </div>

      <div className="-mx-4 flex snap-x snap-proximity gap-3 overflow-x-auto px-4 pb-3 lg:-mx-6 lg:px-6" role="region" aria-label="파이프라인 칸반" tabIndex={0}>
        {byStage.map(({ stage, items }) => (
          <Column
            key={stage}
            stage={stage}
            items={items}
            limit={limits[stage]}
            onMore={() => setLimits((l) => ({ ...l, [stage]: l[stage] + PAGE }))}
            savingIds={sheet.savingIds}
            draggingId={draggingId}
            onOpen={setDetailId}
            onDragStart={setDraggingId}
            onDragEnd={() => setDraggingId(null)}
            onDropCustomer={(id, target) => {
              setDraggingId(null);
              const card = sheet.customers.find((c) => c.id === id);
              if (!card) return;
              const isClosed = card.tags.includes(FAILED_TAG);
              const from: ColumnId = isClosed ? "closed" : card.stage;
              if (from === target) return;
              // 계약 금액이 적혀 있으면 단계 칸을 비워도(리드로 되돌려도) 계속 계약으로 읽힌다. 시트의 금액을 지우는 건 여기서 하지 않는다.
              if (target === "lead" && contractAmountOf(card.tags) > 0) {
                setBlockNote(`${card.company}은(는) 시트에 계약 금액이 적혀 있어 리드로 되돌릴 수 없습니다. 되돌리려면 시트의 '계약 금액'을 먼저 비워 주세요.`);
                return;
              }
              setBlockNote(null);
              // 종료 열로: 종료 처리 창에서 사유를 고른다. 계약된 고객은 종료하지 않는다.
              if (target === "closed") {
                if (card.stage === "won") {
                  setBlockNote(`${card.company}은(는) 계약된 고객이라 종료할 수 없습니다.`);
                  return;
                }
                setPendingClose({ id, company: card.company });
                return;
              }
              // 종료 열에서 다른 열로: 종료를 해제하고(시트 '단계' 비움) 그 열의 단계로 옮긴다. 계약 열은 종료를 해제한 뒤 계약 전환(금액·성사 이유)을 거치게 한다.
              if (isClosed) {
                if (target === "won") {
                  setBlockNote(`${card.company}은(는) 종료된 고객입니다. 먼저 리드·상담·제안 열로 옮겨 종료를 해제한 뒤 계약으로 옮겨 주세요.`);
                  return;
                }
                void (async () => {
                  await sheet.reopenLeads([id]);
                  if (target !== "lead") await sheet.moveStage(id, target);
                })();
                return;
              }
              if (target === "won") {
                setPendingContract({ id, company: card.company });
                return;
              }
              void sheet.moveStage(id, target);
            }}
          />
        ))}
      </div>

      <CloseDialog
        company={pendingClose?.company ?? ""}
        open={pendingClose !== null}
        onOpenChange={(o) => !o && setPendingClose(null)}
        onConfirm={(reason) => {
          if (pendingClose) void sheet.closeLeads([pendingClose.id], reason);
          setPendingClose(null);
        }}
      />

      <ContractDialog
        company={pendingContract?.company ?? ""}
        askAmount
        hideTrigger
        open={pendingContract !== null}
        onOpenChange={(o) => !o && setPendingContract(null)}
        onConfirm={(amount, reason) => {
          if (pendingContract) void sheet.convert(pendingContract.id, amount, reason);
          setPendingContract(null);
        }}
      />

      <LeadDetailSheet
        customer={detail}
        row={detailId ? sheet.meta[detailId]?.row : undefined}
        sheetUrl={sheet.sheetUrl}
        gid={sheet.gid}
        raw={detailId ? sheet.meta[detailId]?.raw : undefined}
        user={sheet.user}
        onRecord={sheet.record}
        onAssign={(id, owner) => sheet.assign([id], owner)}
        onSheetStage={(id, value) => sheet.setSheetStage(id, value)}
        onClose={() => setDetailId(null)}
      />
    </div>
  );
}
