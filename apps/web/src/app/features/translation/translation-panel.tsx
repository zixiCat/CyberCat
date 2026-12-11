import { Alert, Button, Spin } from 'antd';
import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { useSetState } from 'react-use';
import { TextComposer } from '../../components/text-composer';
import { ResultLoading } from '../../components/loading-indicator';
import { AnimatedList } from '../../components/animation/animated-list';
import { readTranslationHistory, searchTranslation, type TranslationEntry } from './translation-api';
import { TranslationResult } from './translation-result';
import { petEvents } from '../pet/pet-activity';

interface TranslationState {
  input: string;
  entry: TranslationEntry | null;
  history: TranslationEntry[];
  historyStatus: 'loading' | 'ready' | 'failed';
  searching: boolean;
  error: string;
  lookupQuery: string;
  translateAsWritten: boolean;
}

export interface TranslationHandle {
  searchText: (text: string) => void;
}

interface TranslationPanelProps {
  ref?: Ref<TranslationHandle>;
}

export const TranslationPanel = ({ ref }: TranslationPanelProps) => {
  const [state, setState] = useSetState<TranslationState>({
    input: '',
    entry: null,
    history: [],
    historyStatus: 'loading',
    searching: false,
    error: '',
    lookupQuery: '',
    translateAsWritten: false,
  });
  const historyRequest = useRef<AbortController | null>(null);
  const activeSearch = useRef<AbortController | null>(null);
  const searchActivity = useRef<number | null>(null);
  const resultRegion = useRef<HTMLDivElement | null>(null);

  const cancelSearch = useCallback(() => {
    activeSearch.current?.abort();
    activeSearch.current = null;
    if (searchActivity.current !== null) petEvents.finish('translation', searchActivity.current, 'cancelled');
    searchActivity.current = null;
  }, []);

  useEffect(() => {
    if (state.entry) {
      resultRegion.current?.focus({ preventScroll: true });
    }
  }, [state.entry]);

  useEffect(() => {
    const controller = new AbortController();
    historyRequest.current = controller;
    void readTranslationHistory(controller.signal).then(
      (history) => {
        if (!controller.signal.aborted) {
          setState({ history, historyStatus: 'ready' });
        }
      },
      () => {
        if (!controller.signal.aborted) {
          setState({ historyStatus: 'failed' });
        }
      },
    );
    return () => {
      controller.abort();
      cancelSearch();
    };
  }, [cancelSearch, setState]);

  const search = async (query = state.input.trim(), translateAsWritten = false) => {
    if (!query) {
      return;
    }
    cancelSearch();
    const controller = new AbortController();
    activeSearch.current = controller;
    const activityId = petEvents.start('translation', 'reading');
    searchActivity.current = activityId;
    setState({ searching: true, error: '', entry: null, lookupQuery: query, translateAsWritten });
    try {
      const { entry, history } = await searchTranslation(query, controller.signal, translateAsWritten);
      if (controller.signal.aborted || activeSearch.current !== controller) {
        return;
      }
      historyRequest.current?.abort();
      setState({ entry, history, historyStatus: 'ready' });
      petEvents.finish('translation', activityId, 'success');
    } catch (error) {
      if (!controller.signal.aborted && activeSearch.current === controller) {
        setState({ error: error instanceof Error ? error.message : 'Could not complete the lookup.' });
        petEvents.finish('translation', activityId, 'error');
      }
    } finally {
      const isCurrent = activeSearch.current === controller;
      if (isCurrent) {
        activeSearch.current = null;
        searchActivity.current = null;
      }
      petEvents.finish('translation', activityId, 'cancelled');
      if (!controller.signal.aborted && isCurrent) {
        setState({ searching: false });
      }
    }
  };

  useImperativeHandle(ref, () => ({
    searchText: (text) => {
      setState({ input: text });
      void search(text);
    },
  }));

  return (
    <section className="panel" aria-label="Translation">
      <div className="flex flex-col gap-5 p-5 text-sm">
        <TextComposer
          id="translation-input"
          label="Look up a word or sentence"
          size="middle"
          allowClear
          autoSize={{ minRows: 1, maxRows: 10 }}
          aria-label="Look up a word or sentence"
          placeholder="Look up a word or sentence"
          maxLength={4000}
          value={state.input}
          onValueChange={(input) => {
            cancelSearch();
            setState({ input, entry: null, error: '', searching: false, lookupQuery: '' });
          }}
          onSubmit={() => void search()}
          isBusy={state.searching}
          actionLabel="Search text"
        />
        {state.lookupQuery && state.lookupQuery !== state.input.trim() && (
          <p className="wrap-anywhere text-(--app-text-secondary)">
            {state.searching ? 'Looking up ' : 'Selected word: '}<strong>{state.lookupQuery}</strong> · Original query: {state.input.trim()}
          </p>
        )}
        {state.error && <Alert title={state.error} type="error" showIcon
          action={<Button type="default" className="operation-button" onClick={() => void search(state.lookupQuery, state.translateAsWritten)}>Retry search</Button>} />}
        <div ref={resultRegion} role="region" aria-label="Lookup result" tabIndex={-1}
          aria-live="polite" aria-busy={state.searching} className="flex flex-col gap-2.5 outline-none empty:hidden">
          {state.searching && <ResultLoading label="Searching translations" />}
          {state.entry && <TranslationResult entry={state.entry}
            onCorrection={(query) => void search(query)}
            onTranslateAsWritten={() => void search(state.entry?.query, true)} />}
        </div>
        {!state.input.trim() && (
          <section className="flex flex-col gap-2.5 border-t border-(--app-border) pt-2.5" aria-label="Recent lookups">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h3 className="text-base font-semibold">Recent lookups</h3>
              <span className="text-(--app-text-secondary)">Latest 100</span>
            </div>
            {state.historyStatus === 'loading' && <Spin aria-label="Loading recent lookups" />}
            {state.historyStatus === 'failed' && <Alert title="Could not load recent lookups." type="warning" showIcon />}
            {state.historyStatus === 'ready' && state.history.length === 0 && (
              <p className="text-(--app-text-secondary)">Your recent lookups will appear here.</p>
            )}
            <AnimatedList className="flex flex-wrap gap-2" itemSelector="button" followPointer>
              {state.history.map((entry) => (
                <Button key={entry.query} className="relative z-10 max-w-full bg-transparent! transition-none!"
                  onClick={() => {
                    cancelSearch();
                    setState({ input: entry.query, error: '', lookupQuery: entry.query, searching: false });
                    if (entry.result.kind === 'unrecognized') {
                      void search(entry.query);
                    } else {
                      setState({ entry });
                    }
                  }}>
                  <span className="truncate" lang={entry.result.sourceLanguage}>{entry.query}</span>
                </Button>
              ))}
            </AnimatedList>
          </section>
        )}
      </div>
    </section>
  );
};
