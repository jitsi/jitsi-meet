/* eslint-disable arrow-body-style */

import React, { ComponentType, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector, useStore } from 'react-redux';

import { createPollEvent } from '../../analytics/AnalyticsEvents';
import { sendAnalytics } from '../../analytics/functions';
import { IReduxState } from '../../app/types';
import { isServerFeatureSupported } from '../../base/connection/functions';
import { getLocalParticipant } from '../../base/participants/functions';
import { savePoll, setPollEditDraft } from '../actions';
import { ANSWERS_LIMIT, POLLS_SINGLE_ANSWER_FEATURE } from '../constants';
import { getPollAnswersToSend, hasIdenticalAnswers } from '../functions';
import { IAnswerData, IPollData } from '../types';

/**
 * The type of the React {@code Component} props of inheriting component.
 */
type InputProps = {
    setCreateMode: (mode: boolean) => void;
};

/*
 * Props that will be passed by the AbstractPollCreate to its
 * concrete implementations (web/native).
 **/
export type AbstractProps = InputProps & {
    addAnswer: (index?: number) => void;
    answers: Array<IAnswerData>;
    editingPoll: IPollData | undefined;
    editingPollId: string | undefined;
    isSubmitDisabled: boolean;
    onSubmit: (event?: FormEvent<HTMLFormElement>) => void;
    question: string;
    removeAnswer: (index: number) => void;
    setAnswer: (index: number, value: IAnswerData) => void;
    setQuestion: (question: string) => void;
    setSingleAnswer: (singleAnswer: boolean) => void;
    showSingleAnswer: boolean;
    singleAnswer: boolean;
    t: Function;
};

/**
 * Higher Order Component taking in a concrete PollCreate component and
 * augmenting it with state/behavior common to both web and native implementations.
 *
 * @param {React.AbstractComponent} Component - The concrete component.
 * @returns {React.AbstractComponent}
 */


const AbstractPollCreate = (Component: ComponentType<AbstractProps>) => (props: InputProps) => {

    const { setCreateMode } = props;

    const pollState = useSelector((state: IReduxState) => state['features/polls'].polls);

    const editingPoll: [ string, IPollData ] | null = useMemo(() => {
        if (!pollState) {
            return null;
        }

        for (const key in pollState) {
            if (pollState.hasOwnProperty(key) && pollState[key].editing) {
                return [ key, pollState[key] ];
            }
        }

        return null;
    }, [ pollState ]);

    // The changes typed before the form was closed, if the edit was left open.
    const editDraft = editingPoll?.[1].editDraft;

    const answerResults = useMemo(() => {
        if (editDraft) {
            return editDraft.answers;
        }

        return editingPoll
            ? editingPoll[1].answers
            : [
                {
                    name: ''
                },
                {
                    name: ''
                } ];
    }, [ editingPoll ]);

    const questionResult = useMemo(() => {
        if (editDraft) {
            return editDraft.question;
        }

        return editingPoll ? editingPoll[1].question : '';
    }, [ editingPoll ]);

    const [ question, setQuestion ] = useState(questionResult);

    const [ answers, setAnswers ] = useState(answerResults);

    const [ singleAnswer, setSingleAnswer ] = useState(
        Boolean(editDraft ? editDraft.singleAnswer : editingPoll?.[1].singleAnswer));

    const store = useStore<IReduxState>();
    const editingPollId = editingPoll?.[0];
    const formRef = useRef({ answers, question, singleAnswer });

    formRef.current = { answers, question, singleAnswer };

    // When the form closes while the poll is still being edited (not saved or cancelled), for example because the
    // chat panel was closed, keep the typed changes so that the edit can be picked up where it was left.
    useEffect(() => () => {
        if (editingPollId && store.getState()['features/polls'].polls[editingPollId]?.editing) {
            store.dispatch(setPollEditDraft(editingPollId, formRef.current));
        }
    }, [ editingPollId ]);

    const showSingleAnswer = useSelector(
        (state: IReduxState) => Boolean(state['features/base/config'].showPollSingleAnswerSetting)
            && isServerFeatureSupported(state, POLLS_SINGLE_ANSWER_FEATURE));

    const setAnswer = useCallback((i: number, answer: IAnswerData) => {
        setAnswers(currentAnswers => {
            const newAnswers = [ ...currentAnswers ];

            newAnswers[i] = answer;

            return newAnswers;
        });
    }, [ answers ]);

    const addAnswer = useCallback((i?: number) => {
        if (answers.length >= ANSWERS_LIMIT) {
            return;
        }
        const newAnswers: Array<IAnswerData> = [ ...answers ];

        sendAnalytics(createPollEvent('option.added'));
        newAnswers.splice(typeof i === 'number'
            ? i : answers.length, 0, {
            name: ''
        });
        setAnswers(newAnswers);
    }, [ answers ]);

    const removeAnswer = useCallback(i => {
        if (answers.length <= 2) {
            return;
        }
        const newAnswers = [ ...answers ];

        sendAnalytics(createPollEvent('option.removed'));
        newAnswers.splice(i, 1);
        setAnswers(newAnswers);
    }, [ answers ]);

    const { conference } = useSelector((state: IReduxState) => state['features/base/conference']);

    const dispatch = useDispatch();

    const pollId = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER).toString(36);

    const localParticipant = useSelector(getLocalParticipant);

    // Check if the poll create form can be submitted i.e. if the send button should be disabled.
    const isSubmitDisabled
        = question.trim().length <= 0 // If no question is provided
        || answers.filter(answer => answer.name.trim().length > 0).length < 2 // If not enough options are provided
        || hasIdenticalAnswers(answers); // If duplicate options are provided

    const onSubmit = useCallback(ev => {
        if (ev) {
            ev.preventDefault();
        }

        if (isSubmitDisabled) {
            return;
        }

        const filteredAnswers = getPollAnswersToSend(answers);

        dispatch(savePoll({
            changingVote: false,
            senderId: localParticipant?.id,
            showResults: false,
            lastVote: null,
            question,
            answers: filteredAnswers,
            singleAnswer,
            saved: true,
            editing: false,
            pollId: editingPoll ? editingPoll[0] : pollId
        }));

        sendAnalytics(createPollEvent('created'));

        setCreateMode(false);

    }, [ conference, isSubmitDisabled, question, answers, singleAnswer ]);

    const { t } = useTranslation();

    return (<Component
        addAnswer = { addAnswer }
        answers = { answers }
        editingPoll = { editingPoll?.[1] }
        editingPollId = { editingPoll?.[0] }
        isSubmitDisabled = { isSubmitDisabled }
        onSubmit = { onSubmit }
        question = { question }
        removeAnswer = { removeAnswer }
        setAnswer = { setAnswer }
        setCreateMode = { setCreateMode }
        setQuestion = { setQuestion }
        setSingleAnswer = { setSingleAnswer }
        showSingleAnswer = { showSingleAnswer }
        singleAnswer = { singleAnswer }
        t = { t } />);

};

export default AbstractPollCreate;
