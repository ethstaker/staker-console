import { Link } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";

import { InfoBox } from "@/components/InfoBox";
import { PqRole } from "@/utils/pqRegistration";

interface PqRegistrationNoticeParams {
  role: PqRole;
}

const paths: Record<PqRole, string> = {
  validator: "/pq-registration",
  builder: "/builders/pq-registration",
};

const consequences: Record<PqRole, string> = {
  validator:
    "Every validator must register a post-quantum key, or a consolidation into one that does, before the Izar fork. Validators that are not registered will be exited at the fork. Their balance will be swept to their withdrawal address, or locked if they still have 0x00 credentials.",
  builder:
    "Every builder must register a post-quantum key from its execution address before the Izar fork. This is not optional.",
};

export const PqRegistrationNotice = ({ role }: PqRegistrationNoticeParams) => (
  <InfoBox title="Post-quantum registration required" type="error">
    {consequences[role]}{" "}
    <Link component={RouterLink} to={paths[role]} className="font-semibold">
      Prepare your registration file
    </Link>
    .
  </InfoBox>
);
