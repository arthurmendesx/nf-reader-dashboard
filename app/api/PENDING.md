# Pending

- **Infosimples 603** (token without authorization / usage limit): no paid query until it is resolved.
- **MG only has the summary** (`sefaz/mg/nfce-resumida`): own format, no item code, NCM or EAN.
- **Synthetic fixtures** for the new formats are built from the documented fields: replace them with real responses after the first paid query of the `full` services (SP, CE, RO, AM, BA, GO, RJ), MG and RR.
- **QR reading**: zxing-wasm reads 97 of 112; in production the QR reading should live in the app (live scanner).
- **DF** requires gov.br login or certificate (`state_requires_login`); RS `nfce-svrs` also does, so the summary service is used.
