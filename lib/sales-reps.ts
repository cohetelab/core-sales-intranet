// 영업 담당자 목록. 담당자 배정 전의 리드는 UNASSIGNED로 둔다.
// 이름은 시트 '담당자' 칸·상담 기록·월 목표에 글자 그대로 저장되므로 정하고 나면 바꾸지 않는다(바꾸려면 시트의 담당자 칸도 함께 바꿔야 한다).
export const SALES_REPS = ["이익재(Ian)", "김세현(Connor)", "Kevin", "Jay"] as const;

// 시트의 '담당자' 칸에 옛 담당으로 남아 있는 퇴사자. 시트는 글자 속 영문 이름으로 사람을 알아보는데("문상협(Kevin)"에도 Kevin이 들어 있다),
// 같은 영문 이름의 새 팀원(Kevin)과 섞이지 않도록 이 이름들은 항상 '이전 담당'(미배정 + 원래 이름 보관)으로 읽는다.
export const FORMER_REPS: readonly string[] = ["김유진(Luna)", "양용준(Leo)", "문상협(Kevin)"];

// 관리자 기본값. 환경변수 LEADS_ADMINS(쉼표로 구분한 이름)로 바꿀 수 있다. 관리자는 팀 공용 화면 설정과 다른 사람의 월 목표를 바꿀 수 있다.
export const DEFAULT_ADMINS: readonly string[] = ["김세현(Connor)"];

export const UNASSIGNED = "미배정";

// 담당 영업 선택지(배정 안 함 포함)
export const OWNER_OPTIONS: readonly string[] = [UNASSIGNED, ...SALES_REPS];
