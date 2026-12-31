"use client"; import { useRouter } from "next/navigation"; import { Button } from "@/components/ui"; import { useT } from "@/components/client";
export function ClearCompare() { const t = useT(), r = useRouter(); return <Button onClick={() => { localStorage.removeItem("compare"); r.push("/properties"); }}>{t("Clear and choose again")}</Button>; }
