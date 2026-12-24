"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The browser's own dialog, which can also save as PDF. */
export const PrintButton = () => <Button type="button" variant="outline" size="sm" className="print:hidden" onClick={() => window.print()}><Printer aria-hidden />Print or save as PDF</Button>;
