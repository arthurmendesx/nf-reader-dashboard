import Constants from "expo-constants";

// Mirrors the API's Submission (app/api/src/entities/Submissions): what the web reads of it.
export type SubmissionStep =
  | "validate_receipt"
  | "check_company"
  | "fetch_invoice"
  | "classify_items"
  | "done";

export type SubmissionItem = {
  description: string;
  total: number;
  brand: string | null;
  category: string | null;
  segment: string | null;
  needsReview: boolean;
};

export type Submission = {
  id: string;
  step: SubmissionStep;
  error: string | null;
  accessKey: string | null;
  storeName: string | null;
  total: number | null;
  items: SubmissionItem[];
};

// The API runs on the machine that serves the bundle, so it shares Metro's host: 127.0.0.1 with
// `--localhost` (USB phone or emulator, through `adb reverse tcp:3333 tcp:3333`), the LAN IP otherwise.
const metroHost = Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost";

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? `http://${metroHost}:3333`;

// No login yet: one of the mock panelists (1001-1005).
const PANELIST_ID = Number(process.env.EXPO_PUBLIC_PANELIST_ID ?? 1001);

const POLL_INTERVAL_MS = 1000;
const POLL_TIMEOUT_MS = 5 * 60_000;

const request = async <T>(path: string, init?: RequestInit) => {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { "content-type": "application/json" },
  });

  if (!response.ok) throw new Error(`HTTP ${response.status} on ${path}`);

  return (await response.json()) as T;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isFinished = ({ step, error }: Submission) => step === "done" || Boolean(error);

export const createSubmission = async (qrText: string) => {
  const { submissionId } = await request<{ submissionId: string }>("/submissions", {
    method: "POST",
    body: JSON.stringify({ panelistId: PANELIST_ID, qrText }),
  });

  return submissionId;
};

// Polls until the queue finishes or stops the receipt, handing every read to onUpdate.
export const followSubmission = async (
  submissionId: string,
  onUpdate: (submission: Submission) => void,
) => {
  const deadline = Date.now() + POLL_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const submission = await request<Submission>(`/submissions/${submissionId}`);

    onUpdate(submission);

    if (isFinished(submission)) return;

    await sleep(POLL_INTERVAL_MS);
  }

  throw new Error("submission timed out");
};
