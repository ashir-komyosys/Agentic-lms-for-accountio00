# Reading and validating files

## Learning objective

Load UTF-8 CSV data and validate every row before training.

## Lecture notes

Use a context manager to close the file. Check the headers, units and label domain. Give row numbers for invalid entries. Store reviewed inputs separately from computed output. Use the accompanying training.csv file.

## Python example

```python
import csv
with open('training.csv', encoding='utf-8', newline='') as f:
    for i, row in enumerate(csv.DictReader(f), 2):
        if row['label'] not in {'0', '1'}:
            raise ValueError(i)
        print(int(row['count']), int(row['label']))
```

## Practice

Test with a copy containing a blank label. Improve the error message. Preserve the original data.

## Exit question

Which result from this exercise would change if the input changed? Give one concrete example and explain why.
