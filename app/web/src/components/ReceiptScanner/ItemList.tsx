import { StyleSheet, Text, View } from "react-native";

import type { SubmissionItem } from "./api";

type ItemListProps = {
  items: SubmissionItem[];
};

export function ItemList({ items }: ItemListProps) {
  return (
    <View style={styles.list}>
      {items.map(({ description, total, brand, category, segment, needsReview }, index) => (
        <View key={`${description}-${index}`} style={styles.item}>
          <Text style={styles.description}>{description}</Text>

          {Boolean(segment) && <Text style={styles.segment}>{segment}</Text>}

          <Text style={styles.detail}>
            {brand ?? "sem marca"} · {category ?? "sem categoria"} · R$ {total.toFixed(2)}
            {needsReview && "  (revisar)"}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  item: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "#333", paddingBottom: 8 },
  description: { color: "#fff", fontSize: 15, fontWeight: "600" },
  segment: { color: "#7dd3fc", fontSize: 12, textTransform: "uppercase" },
  detail: { color: "#aaa", fontSize: 13 },
});
