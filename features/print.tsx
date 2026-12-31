"use client"; import { Button } from "@/components/ui"; import { useT } from "@/components/client";
export const PrintButton = () => { const t = useT(); return <Button onClick={() => print()}>{t("Print or save as PDF")}</Button>; };
