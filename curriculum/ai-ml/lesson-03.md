# Types, units and conversion

## Learning objective

Convert text to numeric features and keep identifiers intact.

## Lecture notes

CSV fields begin as text. Converting an identifier such as 007 to an integer loses information. Convert values for arithmetic only when their units are known. A missing reading is different from a measurement of zero.

## Python example

```python
record = {'id': '007', 'minutes': '90'}
hours = float(record['minutes']) / 60
print(record['id'], hours)
```

## Practice

Add an empty duration and a zero duration. Specify how you will handle each and explain why.

## Exit question

Which result from this exercise would change if the input changed? Give one concrete example and explain why.
