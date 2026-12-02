import { StyleSheet, Text, View } from "react-native";

import type { Submission, SubmissionStep } from "./api";

// Same order as the queue actions in the API.
const steps: { step: SubmissionStep; label: string }[] = [
  { step: "validate_receipt", label: "Validar chave" },
  { step: "check_company", label: "Consultar CNPJ" },
  { step: "fetch_invoice", label: "Buscar nota na SEFAZ" },
  { step: "classify_items", label: "Classificar itens" },
];

const stateConfig = {
  done: { icon: "✓", color: "#3DBE6B" },
  current: { icon: "…", color: "#208AEF" },
  failed: { icon: "✕", color: "#E5484D" },
  pending: { icon: "·", color: "#777" },
};

const getStepState = ({ step, error }: Submission, index: number) => {
  const currentIndex =
    step === "done" ? steps.length : steps.findIndex((item) => item.step === step);

  if (index < currentIndex) return "done";
  if (index > currentIndex) return "pending";

  return error ? "failed" : "current";
};

type StepListProps = {
  submission: Submission;
};

export function StepList({ submission }: StepListProps) {
  return (
    <View style={styles.list}>
      {steps.map(({ step, label }, index) => {
        const { icon, color } = stateConfig[getStepState(submission, index)];

        return (
          <View key={step} style={styles.row}>
            <Text style={[styles.icon, { color }]}>{icon}</Text>
            <Text style={[styles.label, { color }]}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 20, fontSize: 18, fontWeight: "700", textAlign: "center" },
  label: { fontSize: 16 },
});
