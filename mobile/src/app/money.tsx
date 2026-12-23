import { WithData } from "@/components/with-data";
import { Money } from "@/screens/money";

export default function MoneyRoute() {
  return <WithData>{(S) => <Money S={S} />}</WithData>;
}
