import { WithData } from "@/components/with-data";
import { Owed } from "@/screens/owed";

export default function OwedRoute() {
  return <WithData>{(S) => <Owed S={S} />}</WithData>;
}
