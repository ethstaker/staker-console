import { Navigate, Route, Routes } from "react-router-dom";
import { useConnection } from "wagmi";

import Builders from "@/pages/Builders";
import Consolidate from "@/pages/Consolidate";
import Dashboard from "@/pages/Dashboard";
import Deposit from "@/pages/Deposit";
import Exit from "@/pages/Exit";
import PartialWithdraw from "@/pages/PartialWithdraw";
import PqRegistration from "@/pages/PqRegistration";
import PqRegistrationSubmit from "@/pages/PqRegistrationSubmit";
import TopUp from "@/pages/TopUp";
import Upgrade from "@/pages/Upgrade";
import Version from "@/pages/Version";

function Pages() {
  const { isConnected } = useConnection();

  return (
    <Routes>
      <Route path="/dashboard" element={<Dashboard />} />
      {isConnected && (
        <>
          <Route path="/deposit" element={<Deposit />} />
          <Route path="/topup" element={<TopUp />} />
          <Route path="/upgrade" element={<Upgrade />} />
          <Route path="/consolidate" element={<Consolidate />} />
          <Route path="/withdraw" element={<PartialWithdraw />} />
          <Route path="/exit" element={<Exit />} />
          <Route
            path="/pq-registration"
            element={<PqRegistration key="validator" role="validator" />}
          />
          <Route
            path="/builders/pq-registration"
            element={<PqRegistration key="builder" role="builder" />}
          />
          <Route
            path="/pq-registration/submit"
            element={
              <PqRegistrationSubmit key="validator-submit" role="validator" />
            }
          />
          <Route
            path="/builders/pq-registration/submit"
            element={
              <PqRegistrationSubmit key="builder-submit" role="builder" />
            }
          />
          <Route path="/builders" element={<Builders />} />
        </>
      )}
      <Route path="version" element={<Version />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default Pages;
