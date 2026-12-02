import { CameraView } from "expo-camera";
import { StyleSheet, Text, View } from "react-native";

type QrCameraProps = {
  onScan: (qrText: string) => void;
};

// Mounted only while scanning: unmounting it is what stops the scanner
// (the barcode callback fires on every frame while the QR is in view).
export function QrCamera({ onScan }: QrCameraProps) {
  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => onScan(data)}
      />

      <Text style={styles.hint}>Aponte para o QR code da nota</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "flex-end" },
  hint: {
    alignSelf: "center",
    marginBottom: 48,
    color: "#fff",
    fontSize: 16,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
});
