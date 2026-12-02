import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

import type { Submission } from "./api";
import { ItemList } from "./ItemList";
import { StepList } from "./StepList";

type SubmissionResultProps = {
  submission: Submission | null;
  errorMessage: string;
  onScanAgain: () => void;
};

export function SubmissionResult({
  submission,
  errorMessage,
  onScanAgain,
}: SubmissionResultProps) {
  const isFinished = Boolean(errorMessage || submission?.error || submission?.step === "done");

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {submission && <StepList submission={submission} />}

      {Boolean(submission?.storeName) && (
        <Text style={styles.store}>
          {submission?.storeName}
          {submission?.total != null && ` · R$ ${submission.total.toFixed(2)}`}
        </Text>
      )}

      {submission?.error && <Text style={styles.error}>Motivo: {submission.error}</Text>}

      {Boolean(errorMessage) && <Text style={styles.error}>{errorMessage}</Text>}

      {submission?.step === "done" && <ItemList items={submission.items} />}

      {isFinished && (
        <Pressable style={styles.button} onPress={onScanAgain}>
          <Text style={styles.buttonText}>Escanear outra nota</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { gap: 20, padding: 24, paddingTop: 64 },
  store: { color: "#fff", fontSize: 18, fontWeight: "700" },
  error: { color: "#E5484D", fontSize: 15 },
  button: {
    alignSelf: "center",
    backgroundColor: "#208AEF",
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
});
