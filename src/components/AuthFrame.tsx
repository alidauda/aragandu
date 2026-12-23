/**
 * Sign-in, invite and reset pages: the form alone, on a white card in the
 * middle of the grey shell. The staff side and the buyer portal share it.
 */
export function AuthFrame({
  children,
}: {
  variant?: "farm" | "poultry";
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#f7f8f7] p-6">
      {children}
      <p className="mt-6 text-[12.5px] text-[#8d9893]">© {new Date().getFullYear()} Argandu Farms</p>
    </main>
  );
}
