import { Pressable, StyleSheet, Text, View } from "react-native";

type CameraPermissionProps = {
  onRequest: () => void;
};

export function CameraPermission({ onRequest }: CameraPermissionProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Precisamos da câmera para ler o QR code da nota.</Text>

      <Pressable style={styles.button} onPress={onRequest}>
        <Text style={styles.buttonText}>Permitir câmera</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  text: { color: "#fff", fontSize: 16, textAlign: "center" },
  button: { backgroundColor: "#208AEF", borderRadius: 8, paddingHorizontal: 20, paddingVertical: 12 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
});
