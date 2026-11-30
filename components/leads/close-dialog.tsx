"use client";

import * as React from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CLOSE_REASONS, type CloseReason } from "@/lib/lead-cleanup";

// 한 고객을 종료 처리하는 확인 창(칸반에서 카드를 '종료' 열로 옮길 때). 종료 사유(선택)는 상담 기록에 한 줄로 남고 종료 사유 집계에 쌓인다.
export function CloseDialog({
  company,
  open,
  onOpenChange,
  onConfirm,
}: {
  company: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: CloseReason | null) => void;
}) {
  const [reason, setReason] = React.useState("none");

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setReason("none");
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{company}을(를) 종료 처리할까요?</AlertDialogTitle>
          <AlertDialogDescription>시트의 &lsquo;단계&rsquo; 칸이 &lsquo;실패/종료&rsquo;로 바뀌고 칸반의 종료 열로 옮겨집니다. 종료 열에서 다른 열로 옮기면 종료가 해제됩니다.</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">종료 사유(선택) — 상담 기록에 한 줄로 남습니다</p>
          <Select value={reason} onValueChange={setReason}>
            <SelectTrigger className="h-8 w-48 text-xs" aria-label="종료 사유">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">사유 기록 안 함</SelectItem>
              {CLOSE_REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>취소</AlertDialogCancel>
          <AlertDialogAction onClick={() => onConfirm((CLOSE_REASONS as readonly string[]).includes(reason) ? (reason as CloseReason) : null)}>종료 처리</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
