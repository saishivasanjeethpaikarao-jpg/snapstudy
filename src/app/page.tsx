export default function Home() {
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        textAlign: "center",
      }}
    >
      <div>
        <h1 style={{ fontSize: "1.5rem", fontWeight: 700, marginBottom: "8px" }}>
          Hackcember &apos;26
        </h1>
        <p style={{ color: "#52525b" }}>
          Gemma 4 study reel app — ready for Step 1.
        </p>
      </div>
    </main>
  );
}
