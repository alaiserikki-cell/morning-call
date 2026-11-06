import type { Metadata } from "next";
import CompanySearch from "@/components/CompanySearch";

export const metadata: Metadata = {
  title: "Company analysis — Morning Call",
  description: "Enter a company and get its customer behaviour across app stores and YouTube, with hypotheses, a validation plan and questions to ask.",
};

export default function CompanyPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 pb-20 pt-16 text-center sm:px-6 sm:pt-20">
      <h1 className="mx-auto max-w-3xl text-4xl font-extrabold leading-[1.08] tracking-tight text-ink sm:text-5xl">
        Understand a company&apos;s customers.
      </h1>
      <p className="mx-auto mt-5 max-w-2xl text-base text-muted sm:text-lg">
        Enter a company to see what its customers do and say across app stores and YouTube. You get hypotheses, a plan to validate them, and the questions to ask before assuming anything.
      </p>
      <div className="mt-10">
        <CompanySearch />
      </div>
    </main>
  );
}
