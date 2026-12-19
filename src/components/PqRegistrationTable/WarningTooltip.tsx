import { Warning } from "@mui/icons-material";
import { Box, Tooltip } from "@mui/material";

interface WarningTooltipParams {
  reason: string;
}

export const WarningTooltip = ({ reason }: WarningTooltipParams) => (
  <Tooltip title={reason} placement="right">
    <Box
      component="span"
      className="pointer-events-auto flex items-center text-warning"
      onClick={(e) => e.stopPropagation()}
    >
      <Warning fontSize="small" />
    </Box>
  </Tooltip>
);
