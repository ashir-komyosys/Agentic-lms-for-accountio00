# A first evaluation report

## Learning objective

Report held-out accuracy, list errors and describe limitations.

## Lecture notes

Pick the cutoff using the training split only. Then freeze it. A test score estimates performance under the sampling conditions. Each case has a large effect here. Repeatedly tuning on the test set would make it another training set.

## Python example

```python
cutoff = 3
test = [(0, 0), (3, 0), (5, 1), (8, 1)]
errors = [(x, y) for x, y in test if int(x >= cutoff) != y]
print(errors, 1 - len(errors) / len(test))
```

## Practice

Write a short model card with intended use, input definition, test size, errors and one inappropriate use. Exchange reports with a partner.

## Exit question

Which result from this exercise would change if the input changed? Give one concrete example and explain why.
