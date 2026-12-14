import SignalFeedScreen from '../screens/SignalFeedScreen';
import SignalDetailContent from '../screens/SignalDetailContent';
import { useSelectedSignalId } from '../state/navStore';

// Web: full-width signals table; selecting a row opens its detail in a
// drawer over the right side, closed with the detail header's back arrow.
export default function SignalsSplitView() {
  const [selectedId, setSelectedId] = useSelectedSignalId();

  return (
    <SignalFeedScreen
      onSelectSignal={setSelectedId}
      selectedSignalId={selectedId}
      detailPane={
        selectedId != null ? (
          <SignalDetailContent key={selectedId} signalId={selectedId} onBack={() => setSelectedId(null)} />
        ) : null
      }
    />
  );
}
