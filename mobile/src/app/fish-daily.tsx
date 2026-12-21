import { Gate } from "@/components/gate";
import { FishDaily } from "@/screens/fish-daily";

export default function FishDailyRoute() {
  return <Gate area="fish" wide>{(S) => <FishDaily S={S} />}</Gate>;
}
