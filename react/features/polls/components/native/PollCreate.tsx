import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, SafeAreaView, Text, TextInput, TextStyle, View, ViewStyle } from 'react-native';
import { Divider } from 'react-native-paper';
import { useDispatch, useSelector } from 'react-redux';

import { IReduxState } from '../../../app/types';
import { useKeyboardVisible } from '../../../base/modal/hooks.native';
import BaseTheme from '../../../base/ui/components/BaseTheme.native';
import Button from '../../../base/ui/components/native/Button';
import Input from '../../../base/ui/components/native/Input';
import Switch from '../../../base/ui/components/native/Switch';
import { BUTTON_TYPES } from '../../../base/ui/constants.native';
import { ChatTabs } from '../../../chat/constants';
import { editPoll } from '../../actions';
import { ANSWERS_LIMIT, CHAR_LIMIT } from '../../constants';
import { isIdenticalToPreviousAnswer } from '../../functions';
import AbstractPollCreate, { AbstractProps } from '../AbstractPollCreate';

import { dialogStyles, pollsStyles } from './styles';

const PollCreate = (props: AbstractProps) => {
    const {
        addAnswer,
        answers,
        editingPoll,
        editingPollId,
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
    } = props;

    const answerListRef = useRef<FlatList>(null);
    const dispatch = useDispatch();
    const isKeyboardVisible = useKeyboardVisible();
    const keyboardVisible = Platform.OS === 'android' && isKeyboardVisible;

    /*
     * This ref stores the Array of answer input fields, allowing us to focus on them.
     * This array is maintained by registerFieldRef and the useEffect below.
     */
    const answerInputs = useRef<TextInput[]>([]);
    const registerFieldRef = useCallback((i, input) => {
        if (input === null) {
            return;
        }
        answerInputs.current[i] = input;
    }, [ answerInputs ]);

    useEffect(() => {
        answerInputs.current = answerInputs.current.slice(0, answers.length);
        setTimeout(() => {
            answerListRef.current?.scrollToEnd({ animated: true });
        }, 1000);
    }, [ answers ]);

    /*
     * This state allows us to requestFocus asynchronously, without having to worry
     * about whether a newly created input field has been rendered yet or not.
     */
    const [ lastFocus, requestFocus ] = useState<number | null>(null);
    const { PRIMARY, SECONDARY, TERTIARY } = BUTTON_TYPES;

    useEffect(() => {
        if (lastFocus === null) {
            return;
        }
        const input = answerInputs.current[lastFocus];

        if (input === undefined) {
            return;
        }
        input.focus();

    }, [ answerInputs, lastFocus ]);


    const onQuestionKeyDown = useCallback(() => {
        answerInputs.current[0].focus();
    }, []);

    // Called on keypress in answer fields
    const onAnswerKeyDown = useCallback((index: number, ev) => {
        const { key } = ev.nativeEvent;
        const currentText = answers[index].name;

        if (key === 'Backspace' && currentText === '' && answers.length > 1) {
            removeAnswer(index);
            requestFocus(index > 0 ? index - 1 : 0);
        }
    }, [ answers, addAnswer, removeAnswer, requestFocus ]);

    /* eslint-disable react/no-multi-comp */
    const createRemoveOptionButton = (onPress: () => void) => (
        <Button
            accessibilityLabel = 'polls.create.removeOption'
            id = { t('polls.create.removeOption') }
            labelKey = 'polls.create.removeOption'
            labelStyle = { dialogStyles.optionRemoveButtonText }
            onClick = { onPress }
            style = { dialogStyles.optionRemoveButton }
            type = { TERTIARY } />
    );

    /* eslint-disable react/jsx-no-bind */
    const renderListItem = ({ index }: { index: number; }) => {

        const isIdenticalAnswer = isIdenticalToPreviousAnswer(answers, index);

        return (
            <View
                id = 'option-container'
                style = { dialogStyles.optionContainer as ViewStyle }>
                <Input
                    blurOnSubmit = { false }
                    bottomLabel = { (
                        isIdenticalAnswer ? t('polls.errors.notUniqueOption', { index: index + 1 }) : '') }
                    error = { isIdenticalAnswer }
                    id = { `polls-answer-input-${index}` }
                    label = { t('polls.create.pollOption', { index: index + 1 }) }
                    maxLength = { CHAR_LIMIT }
                    onChange = { name => setAnswer(index,
                        {
                            name
                        }) }
                    onKeyPress = { ev => onAnswerKeyDown(index, ev) }
                    placeholder = { t('polls.create.answerPlaceholder', { index: index + 1 }) }

                    // This is set to help the touch event not be propagated to any subviews.
                    pointerEvents = { 'auto' }
                    ref = { input => registerFieldRef(index, input) }
                    value = { answers[index].name } />
                {
                    answers.length > 2
                    && createRemoveOptionButton(() => removeAnswer(index))
                }
            </View>
        );
    };

    // The chat screen mounts this pane behind the Chat tab too, so take the keyboard only while Polls is on screen.
    const isPollsTabFocused = useSelector((state: IReduxState) => state['features/chat'].focusedTab === ChatTabs.POLLS);

    const renderListHeaderComponent = useMemo(() => (
        <>
            <Input
                autoFocus = { isPollsTabFocused }
                blurOnSubmit = { false }
                customStyles = {{ container: dialogStyles.customContainer }}
                id = { t('polls.create.pollQuestion') }
                label = { t('polls.create.pollQuestion') }
                maxLength = { CHAR_LIMIT }
                onChange = { setQuestion }
                onSubmitEditing = { onQuestionKeyDown }
                placeholder = { t('polls.create.questionPlaceholder') }

                // This is set to help the touch event not be propagated to any subviews.
                pointerEvents = { 'auto' }
                value = { question } />
            <Divider style = { pollsStyles.fieldSeparator as ViewStyle } />
        </>
    ), [ isPollsTabFocused, question ]);

    const singleAnswerLabel = t('polls.create.singleAnswer');

    return (
        <SafeAreaView style = { pollsStyles.pollCreateContainer as ViewStyle }>
            <View style = { pollsStyles.pollCreateSubContainer as ViewStyle }>
                <FlatList
                    ListHeaderComponent = { renderListHeaderComponent }
                    data = { answers }
                    extraData = { answers }
                    keyExtractor = { (item, index) => index.toString() }
                    ref = { answerListRef }
                    renderItem = { renderListItem } />
                <View
                    style = { [
                        pollsStyles.pollCreateButtonsContainer,
                        keyboardVisible && { marginBottom: BaseTheme.spacing[8] }
                    ] as ViewStyle[] }>
                    { showSingleAnswer && <View style = { pollsStyles.switchRow as ViewStyle }>
                        <Switch
                            accessibilityLabel = { singleAnswerLabel }
                            checked = { singleAnswer }
                            id = 'polls-single-answer'
                            onChange = { state => setSingleAnswer(Boolean(state)) } />
                        <Text style = { pollsStyles.switchLabel as TextStyle }>
                            { singleAnswerLabel }
                        </Text>
                    </View> }
                    <Button
                        accessibilityLabel = 'polls.create.addOption'
                        disabled = { answers.length >= ANSWERS_LIMIT }
                        id = { t('polls.create.addOption') }
                        labelKey = 'polls.create.addOption'
                        onClick = { () => {
                            // adding and answer
                            addAnswer();
                            requestFocus(answers.length);
                        } }
                        style = { pollsStyles.pollCreateAddButton }
                        type = { SECONDARY } />
                    <View
                        style = { pollsStyles.buttonRow as ViewStyle }>
                        <Button
                            accessibilityLabel = 'polls.create.cancel'
                            id = { t('polls.create.cancel') }
                            labelKey = 'polls.create.cancel'
                            onClick = { () => {
                                setCreateMode(false);
                                editingPollId
                                && editingPoll?.editing
                                && dispatch(editPoll(editingPollId, false));
                            } }
                            style = { pollsStyles.pollCreateButton }
                            type = { SECONDARY } />
                        <Button
                            accessibilityLabel = 'polls.create.save'
                            disabled = { isSubmitDisabled }
                            id = { t('polls.create.save') }
                            labelKey = 'polls.create.save'
                            onClick = { onSubmit }
                            style = { pollsStyles.pollCreateButton }
                            type = { PRIMARY } />
                    </View>
                </View>
            </View>
        </SafeAreaView>
    );
};

/*
 * We apply AbstractPollCreate to fill in the AbstractProps common
 * to both the web and native implementations.
 */
// eslint-disable-next-line new-cap
export default AbstractPollCreate(PollCreate);
