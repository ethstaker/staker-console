import { Box } from "@mui/material";
import { ReactNode } from "react";

import { WarningTooltip } from "./WarningTooltip";

interface WarnedFieldParams {
  children: ReactNode;
  warning?: string;
}

export const WarnedField = ({ children, warning }: WarnedFieldParams) => (
  <Box className="flex items-center gap-2">
    <Box className="min-w-0 flex-1">{children}</Box>
    <Box className="w-5 shrink-0">
      {warning && <WarningTooltip reason={warning} />}
    </Box>
  </Box>
);
