import { useCameraPermissions } from "expo-camera";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  API_URL,
  type Submission,
  createSubmission,
  followSubmission,
} from "./api";
import { CameraPermission } from "./CameraPermission";
import { QrCamera } from "./QrCamera";
import { SubmissionResult } from "./SubmissionResult";

// Camera -> POST the QR text -> follow the queue steps until the receipt is done or stopped.
export function ReceiptScanner() {
  const [permission, requestPermission] = useCameraPermissions();

  const [scannedText, setScannedText] = useState("");
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  // The scanner fires on every frame until the camera unmounts; state only changes on the
  // next render, so the ref is what stops a second POST for the same QR.
  const hasScannedRef = useRef(false);

  const handleScan = async (qrText: string) => {
    if (hasScannedRef.current) return;

    hasScannedRef.current = true;
    setScannedText(qrText);

    try {
      await followSubmission(await createSubmission(qrText), setSubmission);
    } catch (error) {
      // fetch throws TypeError when nothing answers; our own errors carry the HTTP status
      setErrorMessage(
        error instanceof TypeError
          ? `Sem conexão com a API em ${API_URL}.`
          : `A API respondeu com erro: ${(error as Error).message}`,
      );
    }
  };

  const handleScanAgain = () => {
    hasScannedRef.current = false;
    setScannedText("");
    setSubmission(null);
    setErrorMessage("");
  };

  if (!permission?.granted)
    return (
      <View style={styles.screen}>
        <CameraPermission onRequest={requestPermission} />
      </View>
    );

  return (
    <View style={styles.screen}>
      {scannedText ? (
        <SubmissionResult
          submission={submission}
          errorMessage={errorMessage}
          onScanAgain={handleScanAgain}
        />
      ) : (
        <QrCamera onScan={handleScan} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000" },
});
