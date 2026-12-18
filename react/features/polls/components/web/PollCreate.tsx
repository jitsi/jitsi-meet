import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import Button from '../../../base/ui/components/web/Button';
import Checkbox from '../../../base/ui/components/web/Checkbox';
import Input from '../../../base/ui/components/web/Input';
import { BUTTON_TYPES } from '../../../base/ui/constants.web';
import { editPoll } from '../../actions';
import { ANSWERS_LIMIT, CHAR_LIMIT } from '../../constants';
import AbstractPollCreate, { AbstractProps } from '../AbstractPollCreate';

const useStyles = makeStyles()(theme => {
    return {
        container: {
            height: '100%',
            position: 'relative'
        },
        createContainer: {
            padding: '0 24px',
            height: 'calc(100% - 88px)',
            overflowY: 'auto'
        },
        header: {
            ...theme.typography.heading6,
            color: theme.palette.pollsTitle,
            margin: '24px 0 16px'
        },
        questionContainer: {
            paddingBottom: '24px',
            borderBottom: `1px solid ${theme.palette.pollsSeparator}`
        },
        answerList: {
            listStyleType: 'none',
            margin: 0,
            padding: 0
        },
        answer: {
            marginBottom: '24px'
        },
        removeOption: {
            ...theme.typography.bodyShortRegular,
            color: theme.palette.link01,
            marginTop: '8px',
            border: 0,
            background: 'transparent'
        },
        singleAnswer: {
            marginBottom: '24px'
        },
        addButtonContainer: {
            display: 'flex'
        },
        footer: {
            position: 'absolute',
            bottom: 0,
            display: 'flex',
            justifyContent: 'flex-end',
            padding: '24px',
            width: '100%',
            boxSizing: 'border-box'
        },
        buttonMargin: {
            marginRight: theme.spacing(3)
        }
    };
});

const PollCreate = ({
    addAnswer,
    answers,
    editingPoll,
    editingPollId,
    isPollTooLong,
    isSubmitDisabled,
    onSubmit,
    question,
    removeAnswer,
    setAnswer,
    setCreateMode,
    setQuestion,
    setSingleAnswer,
    showSingleAnswer,
    singleAnswer,
    t
}: AbstractProps) => {
    const { classes } = useStyles();
    const dispatch = useDispatch();

    const questionInputRef = useRef<HTMLTextAreaElement>(null);

    /*
     * This ref stores the Array of answer input fields, allowing us to focus on them.
     * This array is maintained by registerfieldRef and the useEffect below.
     */
    const answerInputs = useRef<Array<HTMLTextAreaElement>>([]);
    const registerFieldRef = useCallback((i, r) => {
        if (r === null) {
            return;
        }
        answerInputs.current[i] = r;
    }, [ answerInputs ]);

    useEffect(() => {
        answerInputs.current = answerInputs.current.slice(0, answers.length);
    }, [ answers ]);

    /*
     * This state allows us to requestFocus asynchronously, without having to worry
     * about whether a newly created input field has been rendered yet or not.
     * Each request is a new object: the reset to null below is rendered later than a key press, so a request
     * for the same index can come before it. With a plain index the state would not change and the field
     * would not get the focus.
     */
    const [ lastFocus, setLastFocus ] = useState<{ index: number; } | null>(null);
    const requestFocus = useCallback((index: number | null) => {
        setLastFocus(index === null ? null : { index });
    }, []);

    useEffect(() => {
        if (lastFocus === null) {
            return;
        }
        const input = answerInputs.current[lastFocus.index];

        if (input === undefined) {
            return;
        }
        input.focus();
        requestFocus(null);
    }, [ answers, lastFocus, requestFocus ]);

    const checkModifiers = useCallback(ev => {
        // Composition events used to add accents to characters
        // despite their absence from standard US keyboards,
        // to build up logograms of many Asian languages
        // from their base components or categories and so on.
        if (ev.isComposing || ev.keyCode === 229) {
            // keyCode 229 means that user pressed some button,
            // but input method is still processing that.
            // This is a standard behavior for some input methods
            // like entering japanese or сhinese hieroglyphs.
            return true;
        }

        if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) {
            ev.preventDefault();

            if (!isSubmitDisabled) {
                onSubmit();
            }

            return true;
        }
        if (ev.key === 'Enter' && ev.shiftKey) {
            ev.preventDefault();

            return true;
        }
        if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) {
            return true;
        }
    }, [ isSubmitDisabled, onSubmit ]);

    const onQuestionKeyDown = useCallback(ev => {
        if (checkModifiers(ev)) {
            return;
        }

        const { selectionEnd, selectionStart, value } = ev.target;

        if (ev.key === 'Enter') {
            requestFocus(0);
            ev.preventDefault();
        } else if (ev.key === 'ArrowDown'
            && selectionStart === value.length
            && selectionEnd === value.length) {
            requestFocus(0);
            ev.preventDefault();
        }
    }, [ checkModifiers ]);

    // Called on keydown in answer fields
    const onAnswerKeyDown = useCallback((i, ev) => {
        if (checkModifiers(ev)) {
            return;
        }

        const { selectionEnd, selectionStart, value } = ev.target;

        if (ev.key === 'Enter') {
            ev.preventDefault();

            // We add a new option input only if we are on the last option input and below the limit.
            if (i === answers.length - 1) {
                if (answers.length < ANSWERS_LIMIT) {
                    addAnswer(i + 1);
                    requestFocus(i + 1);
                }
            } else {
                requestFocus(i + 1);
            }
        } else if (ev.key === 'Backspace' && value === '' && answers.length > 2) {
            removeAnswer(i);
            requestFocus(i > 0 ? i - 1 : 0);
            ev.preventDefault();
        } else if (ev.key === 'ArrowDown'
            && selectionStart === value.length
            && selectionEnd === value.length) {
            if (i === answers.length - 1) {
                if (answers.length < ANSWERS_LIMIT) {
                    addAnswer();
                    requestFocus(i + 1);
                    ev.preventDefault();
                }
            } else {
                requestFocus(i + 1);
                ev.preventDefault();
            }
        } else if (ev.key === 'ArrowUp'
            && selectionStart === 0
            && selectionEnd === 0) {
            if (i === 0) {
                questionInputRef.current?.focus();
            } else {
                requestFocus(i - 1);
            }
            ev.preventDefault();
        }
    }, [ answers, addAnswer, checkModifiers, removeAnswer, requestFocus ]);

    /* eslint-disable react/jsx-no-bind */
    return (<form
        className = { classes.container }
        onSubmit = { onSubmit }>
        <div className = { classes.createContainer }>
            <div className = { classes.header }>
                { t('polls.create.create') }
            </div>
            <div className = { classes.questionContainer }>
                <Input
                    autoFocus = { true }
                    bottomLabel = { isPollTooLong ? t('polls.notification.tooLongDescription') : '' }
                    error = { isPollTooLong }
                    id = 'polls-create-input'
                    label = { t('polls.create.pollQuestion') }
                    maxLength = { CHAR_LIMIT }
                    onChange = { setQuestion }
                    onKeyDown = { onQuestionKeyDown }
                    placeholder = { t('polls.create.questionPlaceholder') }
                    ref = { questionInputRef }
                    textarea = { true }
                    value = { question } />
            </div>
            <ol className = { classes.answerList }>
                {answers.map((answer, i: number) => {

                    const isIdenticalAnswer = answers.slice(0, i).length === 0 ? false
                        : answers.slice(0, i).some(prevAnswer =>
                            prevAnswer.name === answer.name
                            && prevAnswer.name !== '' && answer.name !== '');

                    return (<li
                        className = { classes.answer }
                        key = { i }>
                        <Input
                            bottomLabel = { (isIdenticalAnswer ? t('polls.errors.notUniqueOption',
                             { index: i + 1 }) : '') }
                            error = { isIdenticalAnswer }
                            id = { `polls-answer-input-${i}` }
                            label = { t('polls.create.pollOption', { index: i + 1 }) }
                            maxLength = { CHAR_LIMIT }
                            onChange = { name => setAnswer(i, {
                                name
                            }) }
                            onKeyDown = { ev => onAnswerKeyDown(i, ev) }
                            placeholder = { t('polls.create.answerPlaceholder', { index: i + 1 }) }
                            ref = { r => registerFieldRef(i, r) }
                            textarea = { true }
                            value = { answer.name } />

                        {answers.length > 2
                            && <button
                                className = { classes.removeOption }
                                data-testid = { `remove-polls-answer-input-${i}` }
                                onClick = { () => removeAnswer(i) }
                                type = 'button'>
                                {t('polls.create.removeOption')}
                            </button>}
                    </li>);
                }
                )}
            </ol>
            { showSingleAnswer && <div className = { classes.singleAnswer }>
                <Checkbox
                    checked = { singleAnswer }
                    id = 'polls-single-answer'
                    label = { t('polls.create.singleAnswer') }
                    name = 'polls-single-answer'
                    onChange = { ev => setSingleAnswer(ev.target.checked) } />
            </div> }
            <div className = { classes.addButtonContainer }>
                <Button
                    accessibilityLabel = { t('polls.create.addOption') }
                    disabled = { answers.length >= ANSWERS_LIMIT }
                    labelKey = { 'polls.create.addOption' }
                    onClick = { () => {
                        addAnswer();
                        requestFocus(answers.length);
                    } }
                    type = { BUTTON_TYPES.SECONDARY } />
            </div>
        </div>
        <div className = { classes.footer }>
            <Button
                accessibilityLabel = { t('polls.create.cancel') }
                className = { classes.buttonMargin }
                labelKey = { 'polls.create.cancel' }
                onClick = { () => {
                    setCreateMode(false);
                    editingPollId
                    && editingPoll?.editing
                    && dispatch(editPoll(editingPollId, false));
                } }
                type = { BUTTON_TYPES.SECONDARY } />
            <Button
                accessibilityLabel = { t('polls.create.save') }
                disabled = { isSubmitDisabled }
                isSubmit = { true }
                labelKey = { 'polls.create.save' } />
        </div>
    </form>);
};

/*
 * We apply AbstractPollCreate to fill in the AbstractProps common
 * to both the web and native implementations.
 */
// eslint-disable-next-line new-cap
export default AbstractPollCreate(PollCreate);
