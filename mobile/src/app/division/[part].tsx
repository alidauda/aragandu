import { useLocalSearchParams } from "expo-router";

import { WithData } from "@/components/with-data";
import { DIVISIONS, type DivisionKey } from "@/farm/money";
import { Division } from "@/screens/division";

export default function DivisionRoute() {
  const asked = useLocalSearchParams<{ part: string }>().part;
  const part: DivisionKey = asked && asked in DIVISIONS ? (asked as DivisionKey) : "layers";
  return <WithData>{(S) => <Division S={S} part={part} />}</WithData>;
}
