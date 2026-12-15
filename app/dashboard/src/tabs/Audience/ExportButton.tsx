// Every pid of the audience, not only the page on screen.
export const ExportButton = ({ panelistIds }: { panelistIds: number[] }) => {
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([["pid", ...panelistIds].join("\n")], { type: "text/csv" }),
    );
    const link = document.createElement("a");

    link.href = url;
    link.download = "publico.csv";
    link.click();

    URL.revokeObjectURL(url);
  };

  return (
    <button disabled={!panelistIds.length} onClick={download}>
      Baixar {panelistIds.length} pids (CSV)
    </button>
  );
};
